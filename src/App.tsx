import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Play,
  Square,
  Upload,
  SlidersHorizontal,
  Trophy,
  Music,
  Loader2,
  Volume2,
  X,
  Disc3,
  Globe2,
  Heart,
  Trash2,
  PenTool,
  LogIn,
  LogOut,
  RefreshCw,
  Coins,
  Palette,
  ShoppingBag,
  Check,
  Lock,
  Edit3,
  Snowflake,
  Sparkles,
  Image as ImageIcon,
  Mic2,
  Clock,
  ArrowUpDown,
  Star,
  Copy,
  FolderOpen,
  Wand2,
  Maximize2,
  Minimize2,
  Drum,
  Zap,
  Waves,
  Leaf,
  Moon,
  Gamepad2,
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import type {
  CommunityChartDoc,
  CompactChartConnector,
  CompactChartNote,
  CustomSkinDoc,
  EditorSongSource,
  GameMods,
  LibraryEngine,
  LocalChartRecord,
  OsuBeatmapSet,
  OsuSongGroup,
  OsuUnpackedDiff,
  ParsedOsuBeatmap,
  ParsedSekaiChart,
  ParsedTaikoBeatmap,
  PlayEngine,
  PlayResult,
  SkinTargetGame,
  SkinUiTheme,
  SonolusLevelItem,
  SonolusServerKey,
  SonolusSongGroup,
  SonolusVocalOption,
} from './types/rhythm';
import {
  analyzeAudioAndGenerateChart,
  type AutoChartDifficulty,
} from './utils/autoChartGenerator';
import {
  deleteLocalChartRecord,
  deleteLocalSongGroup,
  encodeAudioBufferToWavBuffer,
  listLocalChartRecords,
  loadLocalAudioBlob,
  saveLocalAudioBlob,
  saveLocalChartRecord,
  saveLocalChartRecords,
} from './utils/localChartsDb';
import { parseOsuBeatmap } from './utils/osuParser';
import { parseTaikoBeatmap } from './utils/taikoParser';
import {
  buildSekaiSimLines,
  deduplicateSekaiConnectors,
  deduplicateSekaiNotes,
  parseSonolusLevelData,
  parseSusChart,
} from './utils/sonolusParser';
import { rhythmAudio } from './utils/soundFx';
import {
  customSkinToConfig,
  FREE_STARTER_SKIN_IDS,
  getSkinConfig,
  getSkinTargetGameLabel,
  getSkinUiTheme,
  getTaikoSkinTheme,
  HIT_EFFECTS,
  matchesSkinGameFilter,
  NOTE_SKINS,
  setDynamicSkins,
  SKIN_TARGET_GAME_OPTIONS,
  SOUND_PACKS,
  type NoteSkinConfig,
} from './utils/skins';
import {
  getStaticOsuFileBuffer,
  searchOsuDirect,
  unpackOsuSetStatic,
} from './utils/staticOsuClient';
import {
  searchStaticSekaiLibrary,
  searchStaticUntitledLibrary,
  type SekaiSortMode,
} from './utils/staticSekaiClient';
import {
  buildRecordsFromHistory,
  computeClearTier,
  getOsuDiffTier,
  getOsuDiamonds,
  getTaikoDiffTier,
  getTaikoDiamonds,
  getSonolusDiffTier,
  getSonolusDiamonds,
  loadClearRecords,
  makeOsuDiffKey,
  makeTaikoDiffKey,
  makeSekaiDiffKey,
  mergeClearRecord,
  normalizeSongMatchTitle,
  type ClearRecordsMap,
} from './utils/clearRecords';
import {
  auth,
  deleteCommunityChart,
  deleteCommunitySkin,
  ensureCreatorProfile,
  fetchCommunityCharts,
  fetchCommunitySkins,
  fetchUserLikedChartIds,
  googleProvider,
  incrementCommunityPlayCount,
  incrementSkinPurchaseCount,
  loadUserWallet,
  publishCommunitySkin,
  saveUserWallet,
  signInWithGoogleSafe,
  toggleCommunityLike,
} from './firebase';
import { CoverImage } from './components/CoverImage';
import { OsuCanvas } from './components/OsuCanvas';
import { TaikoCanvas } from './components/TaikoCanvas';
import { SekaiCanvas } from './components/SekaiCanvas';
import { OffsetCalibratorModal } from './components/OffsetCalibratorModal';
import { ResultScreen } from './components/ResultScreen';
import { LocalImportModal } from './components/LocalImportModal';
import { ChartEditor } from './components/ChartEditor';
import { SkinWorkshop } from './components/SkinWorkshop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { HalfCdCarousel, type HalfCdSongItem } from './components/HalfCdCarousel';
import { DifficultyDiamonds } from './components/DifficultyDiamonds';
import { SkinAtmosphereLayer } from './components/SkinAtmosphereLayer';
import { SkinPickerModal, type ManageableSkinEntry } from './components/SkinPickerModal';
import { useFullscreen } from './hooks/useFullscreen';
import {
  API_BASE_STORAGE_KEY,
  DEFAULT_BACKEND_URL,
  ENV_API_BASE,
  getSavedApiBase,
  IS_KNOWN_STATIC_HOST,
} from './utils/apiBase';

const STAGE_BG = `${import.meta.env.BASE_URL}src/assets/images/rhythm_stage_bg_1796913686639.jpg`;
const RECENT_QUERIES_STORAGE_KEY = 'osega_recent_queries_v1';
const RESULTS_STORAGE_KEY = 'beatstage_results_v1';
const MODS_STORAGE_KEY = 'beatstage_mods_v1';
const WALLET_STORAGE_KEY = 'osega_wallet_v1';
const CUSTOM_SKINS_STORAGE_KEY = 'osega_custom_skins_v1';
const FAVORITE_SKINS_STORAGE_KEY = 'osega_favorite_skins_v1';

interface SkinWallet {
  coins: number;
  ownedSkinIds: string[];
}

const SEKAI_DIFF_ORDER: Record<string, number> = {
  EASY: 1,
  NORMAL: 2,
  HARD: 3,
  EXPERT: 4,
  MASTER: 5,
  APPEND: 6,
};

function getSonolusBaseKey(item: SonolusLevelItem, server: 'all' | SonolusServerKey): string {
  const effectiveServer = server === 'all' ? (item.server === 'untitled' ? 'untitled' : 'sekai') : server;
  if (effectiveServer === 'sekai') {
    if (item.musicId) return `sekai-music-${item.musicId}`;
    const stripped = item.name.replace(/-(easy|normal|hard|expert|master|append)$/i, '');
    if (stripped !== item.name) return stripped;
    return `${normalizeSongMatchTitle(item.title)}::${item.artists.trim().toLowerCase()}`;
  }
  const titleNorm = normalizeSongMatchTitle(item.title);
  return titleNorm ? `untitled::${titleNorm}` : item.name;
}

function groupSonolusItems(
  items: SonolusLevelItem[],
  server: 'all' | SonolusServerKey
): SonolusSongGroup[] {
  const map = new Map<string, SonolusSongGroup>();
  for (const item of items) {
    const effectiveServer = server === 'all' ? (item.server === 'untitled' ? 'untitled' : 'sekai') : server;
    const key = getSonolusBaseKey(item, effectiveServer);
    const existing = map.get(key);
    const variantKey = `${item.artists.trim()}::${item.author.trim()}::${item.name.replace(/-(easy|normal|hard|expert|master|append)$/i, '')}`;
    const singerLabel = item.artists || item.author || '標準版本';

    if (existing) {
      if (!existing.levels.some((l) => l.name === item.name)) {
        existing.levels.push(item);
      }
      if (!existing.coverUrl && item.coverUrl) existing.coverUrl = item.coverUrl;
      if (!existing.bgmUrl && item.bgmUrl) existing.bgmUrl = item.bgmUrl;
      if (!existing.musicId && item.musicId) existing.musicId = item.musicId;
      if (item.vocals && item.vocals.length > 0 && (!existing.vocals || item.vocals.length < item.vocals.length)) {
        existing.vocals = item.vocals;
      }
      if (effectiveServer === 'untitled') {
        const variants = existing.variants || [];
        let vTarget = variants.find((v) => v.variantKey === variantKey);
        if (!vTarget) {
          vTarget = {
            variantKey,
            singerLabel,
            artist: item.artists,
            coverUrl: item.coverUrl,
            bgmUrl: item.bgmUrl,
            levels: [],
          };
          variants.push(vTarget);
        }
        if (!vTarget.levels.some((l) => l.name === item.name)) {
          vTarget.levels.push(item);
        }
        existing.variants = variants;
      }
    } else {
      map.set(key, {
        groupKey: key,
        server: item.server,
        musicId: item.musicId,
        title: item.title,
        artists: item.artists,
        author: item.author,
        coverUrl: item.coverUrl,
        bgmUrl: item.bgmUrl,
        levels: [item],
        vocals: item.vocals,
        variants:
          effectiveServer === 'untitled'
            ? [
                {
                  variantKey,
                  singerLabel,
                  artist: item.artists,
                  coverUrl: item.coverUrl,
                  bgmUrl: item.bgmUrl,
                  levels: [item],
                },
              ]
            : undefined,
      });
    }
  }
  const groups = Array.from(map.values());
  const sortLevels = (arr: SonolusLevelItem[]) =>
    arr.sort((a, b) => {
      const oa = SEKAI_DIFF_ORDER[a.difficultyTag.toUpperCase()] ?? 99;
      const ob = SEKAI_DIFF_ORDER[b.difficultyTag.toUpperCase()] ?? 99;
      if (oa !== ob) return oa - ob;
      return (a.rating || 0) - (b.rating || 0);
    });

  for (const g of groups) {
    sortLevels(g.levels);
    if (g.variants) {
      for (const v of g.variants) sortLevels(v.levels);
    }
  }
  return groups;
}

function groupOsuSets(sets: OsuBeatmapSet[]): OsuSongGroup[] {
  const map = new Map<string, OsuSongGroup>();
  for (const set of sets) {
    const normTitle = normalizeSongMatchTitle(set.title);
    const key = normTitle ? `osu::${normTitle}` : `osu::id::${set.id}`;
    const existing = map.get(key);
    if (existing) {
      if (!existing.variants.some((v) => v.id === set.id)) {
        existing.variants.push(set);
      }
    } else {
      map.set(key, {
        groupKey: key,
        title: set.title,
        variants: [set],
      });
    }
  }
  return Array.from(map.values());
}

function pickPreferredDiffIdx(levels: SonolusLevelItem[]): number {
  const pref = ['MASTER', 'EXPERT', 'APPEND', 'HARD', 'NORMAL', 'EASY'];
  for (const tag of pref) {
    const idx = levels.findIndex((l) => l.difficultyTag.toUpperCase() === tag);
    if (idx !== -1) return idx;
  }
  return 0;
}

function calculateCoinsEarned(result: PlayResult): number {
  if (result.autoPlay) return 0;
  const base = result.cleared ? 45 : 15;
  const gradeBonus: Record<PlayResult['grade'], number> = {
    SS: 55,
    S: 40,
    A: 28,
    B: 18,
    C: 10,
    D: 5,
  };
  const accBonus = Math.round((Math.max(0, Math.min(100, result.accuracy)) / 100) * 20);
  const comboBonus = Math.min(25, Math.floor((result.maxCombo || 0) / 25));
  return Math.max(10, base + (gradeBonus[result.grade] ?? 5) + accBonus + comboBonus);
}

class BackendUnavailableError extends Error {
  constructor() {
    super('STATIC_HOST_NO_API');
    this.name = 'BackendUnavailableError';
  }
}

function getErrMsg(err: unknown, fallback = '發生未知錯誤'): string {
  const msg = err instanceof Error ? err.message || fallback : String(err || fallback);
  if (msg === 'Load failed' || msg === 'Failed to fetch') {
    return `無法連線下載資源（${msg}），請確認網路連線或稍後重試`;
  }
  return msg;
}

async function fetchJsonSafe<T>(url: string, fallbackError: string): Promise<T> {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trimStart();

  if (trimmed.startsWith('<') || (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    if (res.status === 404 || res.status === 405 || res.status === 200) {
      throw new BackendUnavailableError();
    }
    throw new Error(`${fallbackError}（HTTP ${res.status}）`);
  }

  let parsed: T & { error?: string };
  try {
    parsed = JSON.parse(rawText) as T & { error?: string };
  } catch {
    throw new Error(`${fallbackError}（伺服器回傳格式無效）`);
  }

  if (!res.ok) {
    throw new Error(parsed?.error || `${fallbackError}（HTTP ${res.status}）`);
  }
  return parsed;
}

const DEFAULT_MODS: GameMods = {
  autoPlay: false,
  noFail: false,
  speedMultiplier: 1,
  sekaiNoteSpeed: 9.5,
  audioOffsetMs: 0,
  bgDim: 0.65,
  mirror: false,
  skinId: 'sekai-classic',
  hitEffectId: 'sekai-burst',
  soundPack: 'sekai',
  hapticsEnabled: true,
};

type ActiveSession =
  | {
      sessionId?: number;
      kind: 'osu';
      beatmap: ParsedOsuBeatmap;
      audioBuffer: AudioBuffer;
      coverUrl: string;
      songKey?: string;
      difficultyKey?: string;
      returnToEditor?: boolean;
    }
  | {
      sessionId?: number;
      kind: 'sekai';
      chart: ParsedSekaiChart;
      audioBuffer: AudioBuffer;
      title: string;
      artist: string;
      difficulty: string;
      coverUrl: string;
      songKey?: string;
      difficultyKey?: string;
      returnToEditor?: boolean;
    }
  | {
      sessionId?: number;
      kind: 'taiko';
      beatmap: ParsedTaikoBeatmap;
      audioBuffer: AudioBuffer;
      coverUrl: string;
      songKey?: string;
      difficultyKey?: string;
      returnToEditor?: boolean;
    };

type MainTab = 'library' | 'local' | 'community' | 'history' | 'settings';

export default function App() {
  return (
    <ErrorBoundary>
      <BeatStageApp />
    </ErrorBoundary>
  );
}

function BeatStageApp() {
  const [engine, setEngine] = useState<PlayEngine>('sekai');
  const [activeTab, setActiveTab] = useState<MainTab>('library');

  // Firebase Auth
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Search & Library state
  const [query, setQuery] = useState('');
  const [osuStatus, setOsuStatus] = useState<'ranked' | 'loved' | 'all'>('all');
  const [taikoFilter, setTaikoFilter] = useState<'all' | 'native' | 'ranked'>('all');
  const [showGlobalCalibrator, setShowGlobalCalibrator] = useState(false);
  const [sonolusServer, setSonolusServer] = useState<'all' | SonolusServerKey>('all');
  const [sekaiSort, setSekaiSort] = useState<SekaiSortMode>('newest');
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentQueries, setRecentQueries] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_QUERIES_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]).slice(0, 6) : [];
    } catch {
      return [];
    }
  });

  const [osuItems, setOsuItems] = useState<OsuBeatmapSet[]>([]);
  const [sonolusItems, setSonolusItems] = useState<SonolusLevelItem[]>([]);
  const [libraryPage, setLibraryPage] = useState(0);
  const [osuHasMore, setOsuHasMore] = useState(false);
  const [sonolusPageCount, setSonolusPageCount] = useState(1);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState('');
  const osuReqIdRef = useRef(0);
  const sonolusReqIdRef = useRef(0);
  const selectingOsuIdRef = useRef<number | null>(null);
  const osuUnpackTimerRef = useRef<number | null>(null);
  const searchSkipFirstDebounceRef = useRef(true);

  // Community charts state
  const [communityCharts, setCommunityCharts] = useState<CommunityChartDoc[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [communityError, setCommunityError] = useState('');
  const [communityFilter, setCommunityFilter] = useState<'all' | 'sekai' | 'osu' | 'mine'>('all');
  const [communityQuery, setCommunityQuery] = useState('');

  // Global non-blocking notification toast (visible across all tabs)
  const [appToast, setAppToast] = useState<{
    id: number;
    type: 'ok' | 'err' | 'info';
    text: string;
  } | null>(null);
  const appToastTimerRef = useRef<number | null>(null);
  const showAppToast = React.useCallback((type: 'ok' | 'err' | 'info', text: string) => {
    const id = Date.now();
    setAppToast({ id, type, text });
    if (appToastTimerRef.current) window.clearTimeout(appToastTimerRef.current);
    appToastTimerRef.current = window.setTimeout(
      () => setAppToast((cur) => (cur?.id === id ? null : cur)),
      type === 'err' ? 6500 : 4000
    );
  }, []);
  const { isFullscreen, toggleFullscreen } = useFullscreen((reason) =>
    showAppToast('info', reason)
  );

  // Selected items, multi-singer variants & unpacked osu diffs
  const [selectedOsuGroupKey, setSelectedOsuGroupKey] = useState<string | null>(null);
  const [selectedOsuSet, setSelectedOsuSet] = useState<OsuBeatmapSet | null>(null);
  const [unpackedDiffs, setUnpackedDiffs] = useState<OsuUnpackedDiff[]>([]);
  const [selectedUnpackedIdx, setSelectedUnpackedIdx] = useState(0);
  const [unpackingSet, setUnpackingSet] = useState(false);
  const [selectedSonolusGroup, setSelectedSonolusGroup] = useState<SonolusSongGroup | null>(null);
  const [selectedSonolusVariantIdx, setSelectedSonolusVariantIdx] = useState(0);
  const [selectedVocalIdx, setSelectedVocalIdx] = useState(0);
  const [selectedSonolusDiffIdx, setSelectedSonolusDiffIdx] = useState(0);

  // Local imported & user-created charts category (IndexedDB)
  const [localCharts, setLocalCharts] = useState<LocalChartRecord[]>([]);
  const [selectedLocalDiffBySong, setSelectedLocalDiffBySong] = useState<Record<string, string>>({});
  const [localNotice, setLocalNotice] = useState<string>('');
  const [localBusyKey, setLocalBusyKey] = useState<string | null>(null);

  // Untitled auto-generated difficulty versions per song group
  const [untitledAutoLevelsMap, setUntitledAutoLevelsMap] = useState<
    Record<string, SonolusLevelItem[]>
  >({});
  const [generatingUntitledKey, setGeneratingUntitledKey] = useState<string | null>(null);
  const untitledGeneratedChartsRef = useRef<
    Map<
      string,
      {
        sekaiChart: ParsedSekaiChart;
        notes: CompactChartNote[];
        connectors: CompactChartConnector[];
        bpm: number;
      }
    >
  >(new Map());

  const osuGroups = React.useMemo(() => groupOsuSets(osuItems), [osuItems]);
  const selectedOsuGroup = React.useMemo(() => {
    if (!selectedOsuGroupKey) {
      return osuGroups.find((g) => g.variants.some((v) => v.id === selectedOsuSet?.id)) || null;
    }
    return osuGroups.find((g) => g.groupKey === selectedOsuGroupKey) || null;
  }, [osuGroups, selectedOsuGroupKey, selectedOsuSet]);

  const sonolusGroups = React.useMemo(
    () => groupSonolusItems(sonolusItems, sonolusServer),
    [sonolusItems, sonolusServer]
  );

  const activeSonolusLevels: SonolusLevelItem[] = React.useMemo(() => {
    if (!selectedSonolusGroup) return [];
    const variant = selectedSonolusGroup.variants?.[selectedSonolusVariantIdx];
    const baseLevels = variant ? variant.levels : selectedSonolusGroup.levels;
    if (selectedSonolusGroup.server === 'untitled') {
      const autoLevels = untitledAutoLevelsMap[selectedSonolusGroup.groupKey] || [];
      if (autoLevels.length > 0) {
        return [...baseLevels, ...autoLevels];
      }
    }
    return baseLevels;
  }, [selectedSonolusGroup, selectedSonolusVariantIdx, untitledAutoLevelsMap]);

  const activeSonolusVocals: SonolusVocalOption[] = React.useMemo(() => {
    if (!selectedSonolusGroup) return [];
    return selectedSonolusGroup.vocals || [];
  }, [selectedSonolusGroup]);

  const selectedVocal: SonolusVocalOption | null =
    activeSonolusVocals[selectedVocalIdx] || activeSonolusVocals[0] || null;

  const selectedSonolus: SonolusLevelItem | null = React.useMemo(() => {
    const base = activeSonolusLevels[selectedSonolusDiffIdx] || activeSonolusLevels[0] || null;
    if (!base) return null;
    if (!selectedVocal) return base;
    return {
      ...base,
      bgmUrl: selectedVocal.bgmUrl,
      artists: `${base.artists}${selectedVocal.singers ? ` · ${selectedVocal.singers}` : ''}`,
    };
  }, [activeSonolusLevels, selectedSonolusDiffIdx, selectedVocal]);

  // Wallet, Custom Skins & Community Skin Shop
  const [wallet, setWallet] = useState<SkinWallet>(() => {
    try {
      const saved = localStorage.getItem(WALLET_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SkinWallet>;
        return {
          coins: typeof parsed.coins === 'number' ? Math.max(0, parsed.coins) : 150,
          ownedSkinIds: Array.from(
            new Set([
              ...FREE_STARTER_SKIN_IDS,
              ...(Array.isArray(parsed.ownedSkinIds) ? parsed.ownedSkinIds : []),
            ])
          ),
        };
      }
    } catch {
      // ignore
    }
    return { coins: 150, ownedSkinIds: [...FREE_STARTER_SKIN_IDS] };
  });

  const [localCustomSkins, setLocalCustomSkins] = useState<CustomSkinDoc[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_SKINS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CustomSkinDoc[]) : [];
    } catch {
      return [];
    }
  });
  const [communitySkins, setCommunitySkins] = useState<CustomSkinDoc[]>([]);
  const [loadingCommunitySkins, setLoadingCommunitySkins] = useState(false);
  const [skinShopNotice, setSkinShopNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [skinFilter, setSkinFilter] = useState<'all' | 'owned' | 'favorites' | 'community'>('all');
  const [skinGameFilter, setSkinGameFilter] = useState<'all' | SkinTargetGame>('all');
  const [skinManagerQuery, setSkinManagerQuery] = useState('');
  const [skinPickerOpen, setSkinPickerOpen] = useState(false);
  const [favoriteSkinIds, setFavoriteSkinIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FAVORITE_SKINS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : ['sekai-classic'];
    } catch {
      return ['sekai-classic'];
    }
  });
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [editingSkin, setEditingSkin] = useState<CustomSkinDoc | null>(null);

  // Audio preview
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewingUrl, setPreviewingUrl] = useState<string | null>(null);

  // Gameplay loading & active session & editor
  const [launching, setLaunching] = useState(false);
  const [launchingEditor, setLaunchingEditor] = useState(false);
  const [launchError, setLaunchError] = useState('');
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const lastLaunchedSessionRef = useRef<ActiveSession | null>(null);
  const launchingRef = useRef(false);
  const launchingEditorRef = useRef(false);
  const launchSeqRef = useRef(0);
  const sessionSeqRef = useRef(0);
  const [editorSession, setEditorSession] = useState<{
    song: EditorSongSource;
    audioBuffer: AudioBuffer;
    initialEngine: LibraryEngine;
    initialNotes?: CompactChartNote[];
    initialConnectors?: CompactChartConnector[];
  } | null>(null);
  const [lastResult, setLastResult] = useState<PlayResult | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [customApiBase, setCustomApiBase] = useState<string>(() => getSavedApiBase());
  const [isStaticHost, setIsStaticHost] = useState<boolean>(() => {
    const savedApi = getSavedApiBase();
    return IS_KNOWN_STATIC_HOST && !savedApi && !ENV_API_BASE;
  });
  const [apiInputDraft, setApiInputDraft] = useState<string>(
    () => getSavedApiBase() || ENV_API_BASE || DEFAULT_BACKEND_URL
  );

  const apiUrl = (path: string) => {
    const base = (customApiBase || ENV_API_BASE).replace(/\/+$/, '');
    return `${base}${path}`;
  };

  useEffect(() => {
    return () => {
      if (osuUnpackTimerRef.current) {
        window.clearTimeout(osuUnpackTimerRef.current);
      }
      if (appToastTimerRef.current) {
        window.clearTimeout(appToastTimerRef.current);
      }
    };
  }, []);

  const launchPlaySession = (session: ActiveSession) => {
    const withId: ActiveSession = {
      ...session,
      sessionId: ++sessionSeqRef.current,
    };
    lastLaunchedSessionRef.current = withId;
    setActiveSession(withId);
  };

  // Persistent mods & history
  const [mods, setMods] = useState<GameMods>(() => {
    try {
      const saved = localStorage.getItem(MODS_STORAGE_KEY);
      return saved ? { ...DEFAULT_MODS, ...JSON.parse(saved) } : DEFAULT_MODS;
    } catch {
      return DEFAULT_MODS;
    }
  });

  const [history, setHistory] = useState<PlayResult[]>(() => {
    try {
      const saved = localStorage.getItem(RESULTS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [clearRecords, setClearRecords] = useState<ClearRecordsMap>(() => {
    try {
      const savedHist = localStorage.getItem(RESULTS_STORAGE_KEY);
      const parsedHist = savedHist ? (JSON.parse(savedHist) as PlayResult[]) : [];
      return buildRecordsFromHistory(loadClearRecords(), parsedHist);
    } catch {
      return loadClearRecords();
    }
  });

  useEffect(() => {
    setDynamicSkins([...localCustomSkins, ...communitySkins]);
  }, [localCustomSkins, communitySkins]);

  useEffect(() => {
    try {
      localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(wallet));
    } catch {
      // ignore
    }
  }, [wallet]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SKINS_STORAGE_KEY, JSON.stringify(localCustomSkins));
    } catch {
      // ignore
    }
  }, [localCustomSkins]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITE_SKINS_STORAGE_KEY, JSON.stringify(favoriteSkinIds));
    } catch {
      // ignore
    }
  }, [favoriteSkinIds]);

  const loadCommunitySkins = async () => {
    try {
      setLoadingCommunitySkins(true);
      const list = await fetchCommunitySkins(40);
      setCommunitySkins(list);
    } catch {
      // ignore if offline or rules pending
    } finally {
      setLoadingCommunitySkins(false);
    }
  };

  const refreshLocalCharts = async () => {
    const list = await listLocalChartRecords();
    setLocalCharts(list);
  };

  useEffect(() => {
    void refreshLocalCharts();
    void loadCommunitySkins();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        void ensureCreatorProfile(u.uid, u.displayName || 'Player').catch(() => {});
        void fetchUserLikedChartIds(u.uid).then(setLikedIds);
        void loadUserWallet(u.uid).then((remote) => {
          if (remote) {
            setWallet((local) => {
              const mergedOwned = Array.from(
                new Set([
                  ...FREE_STARTER_SKIN_IDS,
                  ...local.ownedSkinIds,
                  ...remote.ownedSkinIds,
                ])
              );
              const mergedCoins = Math.max(local.coins, remote.coins);
              const merged: SkinWallet = {
                coins: mergedCoins,
                ownedSkinIds: mergedOwned,
              };
              const remoteSet = new Set(remote.ownedSkinIds);
              if (
                mergedCoins > remote.coins ||
                mergedOwned.some((id) => !remoteSet.has(id))
              ) {
                void saveUserWallet(u.uid, u.displayName || 'Player', merged).catch(() => {});
              }
              return merged;
            });
          }
        });
      } else {
        setLikedIds(new Set());
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(MODS_STORAGE_KEY, JSON.stringify(mods));
    } catch {
      // ignore storage quota
    }
    rhythmAudio.soundPack = mods.soundPack;
  }, [mods]);

  const persistWalletEverywhere = (nextWallet: SkinWallet) => {
    setWallet(nextWallet);
    if (user) {
      void saveUserWallet(user.uid, user.displayName || 'Player', nextWallet).catch(() => {});
    }
  };

  const isSkinOwned = (
    skin: Pick<NoteSkinConfig, 'id' | 'price'> & { authorId?: string; authorName?: string }
  ) => {
    if (skin.price <= 0) return true;
    if (wallet.ownedSkinIds.includes(skin.id)) return true;
    if (localCustomSkins.some((s) => s.id === skin.id)) return true;
    if (user && skin.authorId === user.uid) return true;
    return false;
  };

  const ownedSkinsList: NoteSkinConfig[] = React.useMemo(() => {
    const allMap = new Map<string, { config: NoteSkinConfig; authorId?: string }>();
    for (const s of NOTE_SKINS) allMap.set(s.id, { config: s });
    for (const s of localCustomSkins) {
      allMap.set(s.id, { config: customSkinToConfig(s), authorId: s.authorId });
    }
    for (const s of communitySkins) {
      if (!allMap.has(s.id)) {
        allMap.set(s.id, { config: customSkinToConfig(s), authorId: s.authorId });
      }
    }
    return Array.from(allMap.values())
      .filter(({ config, authorId }) => isSkinOwned({ id: config.id, price: config.price, authorId }))
      .map(({ config }) => config);
  }, [localCustomSkins, communitySkins, wallet.ownedSkinIds, user]);

  const manageableSkins: ManageableSkinEntry[] = React.useMemo(() => {
    const map = new Map<string, ManageableSkinEntry>();
    for (const s of NOTE_SKINS) {
      map.set(s.id, {
        skin: s,
        isCommunity: false,
        isCustom: false,
        owned: isSkinOwned(s),
      });
    }
    for (const s of localCustomSkins) {
      map.set(s.id, {
        skin: s,
        isCommunity: false,
        isCustom: true,
        owned: true,
      });
    }
    for (const s of communitySkins) {
      if (!map.has(s.id)) {
        map.set(s.id, {
          skin: s,
          isCommunity: true,
          isCustom: true,
          owned: isSkinOwned(s),
        });
      }
    }
    return Array.from(map.values());
  }, [localCustomSkins, communitySkins, wallet.ownedSkinIds, user]);

  const toggleFavoriteSkin = (skinId: string) => {
    setFavoriteSkinIds((prev) =>
      prev.includes(skinId) ? prev.filter((id) => id !== skinId) : [skinId, ...prev]
    );
  };

  const openWorkshopFromTemplate = (template?: NoteSkinConfig | CustomSkinDoc) => {
    if (!template) {
      setEditingSkin(null);
      setWorkshopOpen(true);
      return;
    }
    const copyId = `skin_${Date.now().toString(36)}`;
    const cloned: CustomSkinDoc = {
      id: copyId,
      name: `${template.name} 改`,
      description: template.description || '基於主題皮膚微調',
      price: 0,
      targetGame: template.targetGame || 'all',
      themeStyle: template.themeStyle || 'custom',
      bgMode: template.bgMode || 'follow_song',
      assets: { ...(template.assets || {}) },
      uiTheme:
        'uiTheme' in template && template.uiTheme
          ? { ...template.uiTheme }
          : { ...getSkinUiTheme(template) },
      sekai: { ...template.sekai },
      osu: {
        comboColors: [...template.osu.comboColors],
        ringBorder: template.osu.ringBorder,
        sliderTrack: template.osu.sliderTrack,
      },
      taiko: { ...getTaikoSkinTheme(template) },
      isPublic: false,
    };
    setEditingSkin(cloned);
    setWorkshopOpen(true);
  };

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingUrl(null);
  };

  const togglePreview = (rawUrl: string) => {
    if (!rawUrl) return;
    if (previewingUrl === rawUrl) {
      stopPreview();
      return;
    }
    stopPreview();
    const useDirect = isStaticHost && !customApiBase && !ENV_API_BASE;
    const proxied =
      !useDirect && rawUrl.startsWith('http')
        ? apiUrl(`/api/proxy?url=${encodeURIComponent(rawUrl)}`)
        : rawUrl;
    const audio = new Audio();
    if (useDirect && rawUrl.includes('storage.sekai.best')) {
      audio.crossOrigin = 'anonymous';
    }
    audio.src = proxied;
    audio.volume = 0.55;
    audio.onended = () => setPreviewingUrl(null);
    audio.onerror = () => {
      if (audio.crossOrigin) {
        audio.crossOrigin = null;
        audio.src = rawUrl;
        void audio.play().catch(() => setPreviewingUrl(null));
      } else if (audio.src !== rawUrl) {
        audio.src = rawUrl;
        void audio.play().catch(() => setPreviewingUrl(null));
      } else {
        setPreviewingUrl(null);
      }
    };
    void audio.play().catch(() => setPreviewingUrl(null));
    previewAudioRef.current = audio;
    setPreviewingUrl(rawUrl);
  };

  const OSU_PAGE_SIZE = 24;

  const getTaikoQueryArgs = (filter: 'all' | 'native' | 'ranked') => {
    if (filter === 'native') return { status: 'all' as const, mode: 1 as const };
    if (filter === 'ranked') return { status: 'ranked' as const, mode: 1 as const };
    return { status: 'all' as const, mode: 'all' as const };
  };

  const fetchOsuLibrary = async (
    searchQuery: string,
    statusFilter = engine === 'taiko' ? getTaikoQueryArgs(taikoFilter).status : osuStatus,
    page = 0,
    append = false,
    modeOverride?: 0 | 1 | 'all'
  ) => {
    const targetMode: 0 | 1 | 'all' =
      modeOverride ?? (engine === 'taiko' ? getTaikoQueryArgs(taikoFilter).mode : 0);
    const reqId = ++osuReqIdRef.current;
    try {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
        setLoadingMore(false);
      }
      setListError('');
      const safePage = Math.max(0, page);
      const offset = safePage * OSU_PAGE_SIZE;
      let items: OsuBeatmapSet[] = [];
      let hasMore = false;
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      if (isStaticHost && !hasCustomBackend) {
        items = await searchOsuDirect(searchQuery, statusFilter, OSU_PAGE_SIZE, offset, targetMode);
        hasMore = items.length >= OSU_PAGE_SIZE;
      } else {
        try {
          const params = new URLSearchParams({
            q: searchQuery,
            mode: String(targetMode),
            status: statusFilter,
            offset: String(offset),
            limit: String(OSU_PAGE_SIZE),
          });
          const json = await fetchJsonSafe<{ items?: OsuBeatmapSet[]; hasMore?: boolean }>(
            apiUrl(`/api/osu/search?${params.toString()}`),
            targetMode === 1 || targetMode === 'all' ? '搜尋太鼓達人曲庫失敗' : '搜尋 osu! 曲庫失敗'
          );
          items = json.items || [];
          hasMore = typeof json.hasMore === 'boolean' ? json.hasMore : items.length >= OSU_PAGE_SIZE;
        } catch (err) {
          if (err instanceof BackendUnavailableError) {
            setIsStaticHost(true);
            items = await searchOsuDirect(searchQuery, statusFilter, OSU_PAGE_SIZE, offset, targetMode);
            hasMore = items.length >= OSU_PAGE_SIZE;
          } else {
            throw err;
          }
        }
      }
      if (reqId !== osuReqIdRef.current) return;
      if (append) {
        setOsuItems((prev) => {
          const seen = new Set(prev.map((s) => s.id));
          const merged = [...prev];
          for (const item of items) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
      } else {
        setOsuItems(items);
        const groups = groupOsuSets(items);
        if (
          groups.length > 0 &&
          (!selectedOsuSet || !items.some((s) => s.id === selectedOsuSet.id))
        ) {
          setSelectedOsuGroupKey(groups[0].groupKey);
          void handleSelectOsuSet(groups[0].variants[0], true);
        }
      }
      setOsuHasMore(hasMore);
    } catch (err) {
      if (reqId !== osuReqIdRef.current) return;
      if (!append) setListError(getErrMsg(err, '搜尋 osu! 曲庫失敗'));
    } finally {
      if (reqId === osuReqIdRef.current) {
        setLoadingList(false);
        setLoadingMore(false);
      }
    }
  };

  const fetchSonolusLibrary = async (
    searchQuery: string,
    serverKey: 'all' | SonolusServerKey = sonolusServer,
    page = 0,
    append = false,
    sortMode = sekaiSort
  ) => {
    const reqId = ++sonolusReqIdRef.current;
    try {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
        setLoadingMore(false);
      }
      setListError('');
      const safePage = Math.max(0, page);
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);

      const trimmedQuery = searchQuery.trim();
      const useStaticDirect =
        (isStaticHost && !hasCustomBackend) ||
        (IS_KNOWN_STATIC_HOST && !customApiBase);

      const fetchSingleServer = async (
        targetServer: SonolusServerKey
      ): Promise<{ items: SonolusLevelItem[]; pageCount: number }> => {
        const fullCatalogLimit = targetServer === 'sekai' && !trimmedQuery && !append ? 700 : 15;
        if (useStaticDirect) {
          try {
            const res =
              targetServer === 'sekai'
                ? await searchStaticSekaiLibrary(searchQuery, safePage, sortMode, fullCatalogLimit)
                : await searchStaticUntitledLibrary(searchQuery, safePage);
            let sItems = res.items;
            let sPageCount = res.pageCount;

            if (targetServer === 'sekai' && trimmedQuery && sItems.length === 0 && hasCustomBackend) {
              try {
                const params = new URLSearchParams({
                  server: targetServer,
                  q: searchQuery,
                  page: String(safePage),
                  sort: sortMode,
                  limit: String(fullCatalogLimit),
                });
                const json = await fetchJsonSafe<{ pageCount?: number; items?: SonolusLevelItem[] }>(
                  apiUrl(`/api/sonolus/search?${params.toString()}`),
                  '搜尋世界企劃曲庫失敗'
                );
                const pc = typeof json.pageCount === 'number' ? json.pageCount : 1;
                if (Array.isArray(json.items) && json.items.length > 0 && pc < 400) {
                  sItems = json.items;
                  sPageCount = pc;
                }
              } catch {
                // Keep static empty result
              }
            }
            return { items: sItems, pageCount: sPageCount };
          } catch (staticErr) {
            if (hasCustomBackend) {
              const params = new URLSearchParams({
                server: targetServer,
                q: searchQuery,
                page: String(safePage),
                sort: sortMode,
                limit: String(fullCatalogLimit),
              });
              const json = await fetchJsonSafe<{ pageCount?: number; items?: SonolusLevelItem[] }>(
                apiUrl(`/api/sonolus/search?${params.toString()}`),
                '搜尋世界企劃曲庫失敗'
              );
              return {
                items: json.items || [],
                pageCount: typeof json.pageCount === 'number' ? json.pageCount : 1,
              };
            }
            throw staticErr;
          }
        }
        try {
          const params = new URLSearchParams({
            server: targetServer,
            q: searchQuery,
            page: String(safePage),
            sort: sortMode,
            limit: String(fullCatalogLimit),
          });
          const json = await fetchJsonSafe<{ pageCount?: number; items?: SonolusLevelItem[] }>(
            apiUrl(`/api/sonolus/search?${params.toString()}`),
            '搜尋世界企劃曲庫失敗'
          );
          setIsStaticHost(false);
          let sItems = json.items || [];
          let sPageCount = typeof json.pageCount === 'number' ? json.pageCount : 1;
          const backendIgnoredQuery =
            Boolean(trimmedQuery) &&
            (sItems.length === 0 ||
              (targetServer === 'sekai' && sPageCount >= 400) ||
              (targetServer === 'untitled' && sPageCount >= 100));
          if (backendIgnoredQuery) {
            const fallbackRes =
              targetServer === 'sekai'
                ? await searchStaticSekaiLibrary(searchQuery, safePage, sortMode, fullCatalogLimit)
                : await searchStaticUntitledLibrary(searchQuery, safePage);
            if (
              fallbackRes.items.length > 0 ||
              (targetServer === 'sekai' && sPageCount >= 400) ||
              (targetServer === 'untitled' && sPageCount >= 100)
            ) {
              sItems = fallbackRes.items;
              sPageCount = fallbackRes.pageCount;
            }
          }
          return { items: sItems, pageCount: sPageCount };
        } catch (err) {
          if (err instanceof BackendUnavailableError) {
            setIsStaticHost(true);
          }
          if (err instanceof BackendUnavailableError || targetServer === 'sekai') {
            const res =
              targetServer === 'sekai'
                ? await searchStaticSekaiLibrary(searchQuery, safePage, sortMode, fullCatalogLimit)
                : await searchStaticUntitledLibrary(searchQuery, safePage);
            return { items: res.items, pageCount: res.pageCount };
          }
          throw err;
        }
      };

      let items: SonolusLevelItem[] = [];
      let pageCount = 1;
      if (serverKey === 'all') {
        const [sekaiRes, untitledRes] = await Promise.allSettled([
          fetchSingleServer('sekai'),
          fetchSingleServer('untitled'),
        ]);
        const seen = new Set<string>();
        const pushUnique = (list: SonolusLevelItem[]) => {
          for (const it of list) {
            const k = `${it.server}::${it.name}`;
            if (seen.has(k)) continue;
            seen.add(k);
            items.push(it);
          }
        };
        if (sekaiRes.status === 'fulfilled') {
          pushUnique(sekaiRes.value.items);
          pageCount = Math.max(pageCount, sekaiRes.value.pageCount);
        }
        if (untitledRes.status === 'fulfilled') {
          pushUnique(untitledRes.value.items);
          pageCount = Math.max(pageCount, untitledRes.value.pageCount);
        }
        if (sekaiRes.status === 'rejected' && untitledRes.status === 'rejected') {
          throw sekaiRes.reason;
        }
      } else {
        const single = await fetchSingleServer(serverKey);
        items = single.items;
        pageCount = single.pageCount;
      }

      if (reqId !== sonolusReqIdRef.current) return;
      if (append) {
        setSonolusItems((prev) => {
          const seen = new Set(prev.map((i) => `${i.server}::${i.name}`));
          const merged = [...prev];
          for (const item of items) {
            const k = `${item.server}::${item.name}`;
            if (!seen.has(k)) {
              seen.add(k);
              merged.push(item);
            }
          }
          return merged;
        });
      } else {
        setSonolusItems(items);
        const groups = groupSonolusItems(items, serverKey);
        if (
          groups.length > 0 &&
          (!selectedSonolusGroup ||
            selectedSonolusGroup.server !== serverKey ||
            !groups.some((g) => g.groupKey === selectedSonolusGroup.groupKey))
        ) {
          setSelectedSonolusGroup(groups[0]);
          setSelectedSonolusVariantIdx(0);
          setSelectedVocalIdx(0);
          setSelectedSonolusDiffIdx(pickPreferredDiffIdx(groups[0].levels));
        }
      }
      setSonolusPageCount(pageCount);
    } catch (err) {
      if (reqId !== sonolusReqIdRef.current) return;
      if (!append) setListError(getErrMsg(err, '搜尋世界企劃曲庫失敗'));
    } finally {
      if (reqId === sonolusReqIdRef.current) {
        setLoadingList(false);
        setLoadingMore(false);
      }
    }
  };

  const loadCommunity = async () => {
    try {
      setLoadingCommunity(true);
      setCommunityError('');
      const list = await fetchCommunityCharts(40);
      setCommunityCharts(list);
    } catch (err) {
      setCommunityError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingCommunity(false);
    }
  };

  const recordSearchQuery = (qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    setRecentQueries((prev) => {
      const next = [clean, ...prev.filter((item) => item !== clean)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_QUERIES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    if (activeTab === 'library') {
      setLibraryPage(0);
      if (engine === 'osu' || engine === 'taiko') {
        setSelectedOsuSet(null);
        setSelectedOsuGroupKey('');
        setUnpackedDiffs([]);
        const args =
          engine === 'taiko'
            ? getTaikoQueryArgs(taikoFilter)
            : { status: osuStatus, mode: 0 as const };
        void fetchOsuLibrary(query, args.status, 0, false, args.mode);
      } else {
        void fetchSonolusLibrary(query, sonolusServer, 0, false, sekaiSort);
      }
    } else if (activeTab === 'community') {
      void loadCommunity();
    }
  }, [engine, osuStatus, taikoFilter, sonolusServer, sekaiSort, activeTab]);

  // Smooth 360ms debounced live search while typing
  useEffect(() => {
    if (searchSkipFirstDebounceRef.current) {
      searchSkipFirstDebounceRef.current = false;
      return;
    }
    if (activeTab !== 'library') return;
    const timer = window.setTimeout(() => {
      setLibraryPage(0);
      if (engine === 'osu' || engine === 'taiko') {
        const args =
          engine === 'taiko'
            ? getTaikoQueryArgs(taikoFilter)
            : { status: osuStatus, mode: 0 as const };
        void fetchOsuLibrary(query, args.status, 0, false, args.mode);
      } else {
        void fetchSonolusLibrary(query, sonolusServer, 0, false, sekaiSort);
      }
    }, 360);
    return () => window.clearTimeout(timer);
  }, [query]);

  const runImmediateSearch = (nextQuery: string) => {
    setQuery(nextQuery);
    setSearchFocused(false);
    recordSearchQuery(nextQuery);
    setLibraryPage(0);
    if (engine === 'osu' || engine === 'taiko') {
      const args =
        engine === 'taiko'
          ? getTaikoQueryArgs(taikoFilter)
          : { status: osuStatus, mode: 0 as const };
      void fetchOsuLibrary(nextQuery, args.status, 0, false, args.mode);
    } else {
      void fetchSonolusLibrary(nextQuery, sonolusServer, 0, false, sekaiSort);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runImmediateSearch(query);
  };

  const handleLoadMoreLibrary = () => {
    if (loadingList || loadingMore) return;
    if (engine === 'osu' || engine === 'taiko') {
      if (!osuHasMore) return;
      const nextPage = libraryPage + 1;
      setLibraryPage(nextPage);
      const args =
        engine === 'taiko'
          ? getTaikoQueryArgs(taikoFilter)
          : { status: osuStatus, mode: 0 as const };
      void fetchOsuLibrary(query, args.status, nextPage, true, args.mode);
    } else {
      if (libraryPage + 1 >= sonolusPageCount) return;
      const nextPage = libraryPage + 1;
      setLibraryPage(nextPage);
      void fetchSonolusLibrary(query, sonolusServer, nextPage, true, sekaiSort);
    }
  };

  const loadOsuSetDiffs = async (set: OsuBeatmapSet) => {
    try {
      setUnpackingSet(true);
      let allDiffs: OsuUnpackedDiff[] = [];
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      if (isStaticHost && !hasCustomBackend) {
        const unpacked = await unpackOsuSetStatic(set.id);
        allDiffs = unpacked.difficulties;
      } else {
        try {
          const json = await fetchJsonSafe<{ difficulties?: OsuUnpackedDiff[] }>(
            apiUrl(`/api/osu/set/${set.id}`),
            '無法載入譜面難度'
          );
          allDiffs = json.difficulties || [];
        } catch (err) {
          if (err instanceof BackendUnavailableError) {
            setIsStaticHost(true);
            const unpacked = await unpackOsuSetStatic(set.id);
            allDiffs = unpacked.difficulties;
          } else {
            throw err;
          }
        }
      }
      if (selectingOsuIdRef.current !== set.id) return;
      const preferMode = engine === 'taiko' ? 1 : 0;
      const diffs: OsuUnpackedDiff[] = allDiffs.filter((d) => d.mode === preferMode);
      setUnpackedDiffs(diffs.length > 0 ? diffs : allDiffs);
    } catch (err) {
      if (selectingOsuIdRef.current !== set.id) return;
      setLaunchError(getErrMsg(err, '無法載入譜面難度'));
    } finally {
      if (selectingOsuIdRef.current === set.id) {
        setUnpackingSet(false);
      }
    }
  };

  const handleSelectOsuSet = (set: OsuBeatmapSet, immediate = true) => {
    selectingOsuIdRef.current = set.id;
    setSelectedOsuSet(set);
    setLaunchError('');
    setUnpackedDiffs([]);
    setSelectedUnpackedIdx(0);

    if (osuUnpackTimerRef.current) {
      window.clearTimeout(osuUnpackTimerRef.current);
      osuUnpackTimerRef.current = null;
    }

    if (immediate) {
      void loadOsuSetDiffs(set);
    } else {
      setUnpackingSet(true);
      osuUnpackTimerRef.current = window.setTimeout(() => {
        osuUnpackTimerRef.current = null;
        void loadOsuSetDiffs(set);
      }, 240);
    }
  };

  const handleSelectOsuGroup = (group: OsuSongGroup, immediate = false) => {
    setSelectedOsuGroupKey(group.groupKey);
    const preferredVariant = group.variants[0];
    if (preferredVariant) {
      handleSelectOsuSet(preferredVariant, immediate);
    }
  };

  const handleSelectSonolusGroup = (group: SonolusSongGroup) => {
    setSelectedSonolusGroup(group);
    setSelectedSonolusVariantIdx(0);
    setSelectedVocalIdx(0);
    setSelectedSonolusDiffIdx(pickPreferredDiffIdx(group.levels));
    setLaunchError('');
  };

  const handleSelectSonolusVariant = (variantIdx: number) => {
    if (!selectedSonolusGroup?.variants?.[variantIdx]) return;
    setSelectedSonolusVariantIdx(variantIdx);
    const vLevels = selectedSonolusGroup.variants[variantIdx].levels;
    setSelectedSonolusDiffIdx(pickPreferredDiffIdx(vLevels));
  };

  const startOsuPlay = async () => {
    if (!selectedOsuSet || launchingRef.current) return;
    const targetDiff = unpackedDiffs[selectedUnpackedIdx];
    if (!targetDiff) {
      setLaunchError('請先等待譜面難度載入完成');
      return;
    }

    launchingRef.current = true;
    const mySeq = ++launchSeqRef.current;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunching(true);
      setLaunchError('');

      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      let osuText = '';
      let audioArrayBuf: ArrayBuffer;
      let bgUrl = selectedOsuSet.coverUrl;

      const readOsuStatic = async () => {
        const osuBuf = await getStaticOsuFileBuffer(selectedOsuSet.id, targetDiff.filename);
        osuText = new TextDecoder('utf-8').decode(osuBuf);
        const parsedPreview = parseOsuBeatmap(osuText);
        const audioFile = parsedPreview.audioFilename || targetDiff.audioFilename;
        audioArrayBuf = await getStaticOsuFileBuffer(selectedOsuSet.id, audioFile);
        const bgFile = parsedPreview.backgroundFilename || targetDiff.backgroundFilename;
        if (bgFile) {
          try {
            const bgBuf = await getStaticOsuFileBuffer(selectedOsuSet.id, bgFile);
            bgUrl = URL.createObjectURL(new Blob([bgBuf]));
          } catch {
            // fallback to coverUrl
          }
        }
      };

      if (isStaticHost && !hasCustomBackend) {
        await readOsuStatic();
      } else {
        const osuRes = await fetch(
          apiUrl(`/api/osu/file/${selectedOsuSet.id}?name=${encodeURIComponent(targetDiff.filename)}`),
          { referrerPolicy: 'no-referrer' }
        );
        const osuCT = (osuRes.headers.get('content-type') || '').toLowerCase();
        if (osuRes.status === 404 || osuCT.includes('text/html')) {
          setIsStaticHost(true);
          await readOsuStatic();
        } else {
          if (!osuRes.ok) throw new Error('無法讀取 .osu 譜面檔');
          osuText = await osuRes.text();
          const parsedPreview = parseOsuBeatmap(osuText);
          const audioFile = parsedPreview.audioFilename || targetDiff.audioFilename;
          const audioRes = await fetch(
            apiUrl(`/api/osu/file/${selectedOsuSet.id}?name=${encodeURIComponent(audioFile)}`),
            { referrerPolicy: 'no-referrer' }
          );
          if (!audioRes.ok) throw new Error(`無法載入歌曲音訊 (${audioFile})`);
          audioArrayBuf = await audioRes.arrayBuffer();
          const bgFile = parsedPreview.backgroundFilename || targetDiff.backgroundFilename;
          if (bgFile) {
            bgUrl = apiUrl(`/api/osu/file/${selectedOsuSet.id}?name=${encodeURIComponent(bgFile)}`);
          }
        }
      }

      const audioBuffer = await rhythmAudio.decodeAudio(audioArrayBuf!);
      if (mySeq !== launchSeqRef.current) return;

      if (engine === 'taiko') {
        const parsedTaiko = parseTaikoBeatmap(osuText);
        launchPlaySession({
          kind: 'taiko',
          beatmap: parsedTaiko,
          audioBuffer,
          coverUrl: bgUrl,
          songKey: `taiko:id:${selectedOsuSet.id}`,
          difficultyKey: makeTaikoDiffKey(
            selectedOsuSet.id,
            parsedTaiko.title || selectedOsuSet.title,
            parsedTaiko.version || targetDiff.version
          ),
        });
      } else {
        const parsed = parseOsuBeatmap(osuText);
        launchPlaySession({
          kind: 'osu',
          beatmap: parsed,
          audioBuffer,
          coverUrl: bgUrl,
          songKey: `osu:id:${selectedOsuSet.id}`,
          difficultyKey: makeOsuDiffKey(
            selectedOsuSet.id,
            parsed.title || selectedOsuSet.title,
            parsed.version || targetDiff.version
          ),
        });
      }
    } catch (err) {
      if (mySeq === launchSeqRef.current) {
        setLaunchError(
          getErrMsg(err, engine === 'taiko' ? '啟動太鼓達人譜面失敗' : '啟動 osu! 譜面失敗')
        );
      }
    } finally {
      launchingRef.current = false;
      setLaunching(false);
    }
  };

  const fetchAudioBufferFromUrl = async (rawAudioUrl: string): Promise<AudioBuffer> => {
    const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
    const isDirectSekaiBgm = rawAudioUrl.includes('storage.sekai.best');
    const bgmFetchUrl =
      (isStaticHost && !hasCustomBackend) || isDirectSekaiBgm
        ? rawAudioUrl
        : apiUrl(`/api/proxy?url=${encodeURIComponent(rawAudioUrl)}`);
    let audioRes = await fetch(bgmFetchUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!audioRes.ok && bgmFetchUrl !== rawAudioUrl) {
      audioRes = await fetch(rawAudioUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' });
    }
    if (!audioRes.ok) throw new Error(`無法載入歌曲音訊（HTTP ${audioRes.status}）`);
    return rhythmAudio.decodeAudio(await audioRes.arrayBuffer());
  };

  const generateUntitledDifficulties = async (group: SonolusSongGroup) => {
    const bgmUrl =
      selectedVocal?.bgmUrl ||
      group.bgmUrl ||
      group.levels[0]?.bgmUrl ||
      '';
    if (!bgmUrl) {
      setLaunchError('此 Untitled 曲目沒有音訊來源可分析');
      return;
    }
    try {
      setGeneratingUntitledKey(group.groupKey);
      setLaunchError('');
      const audioBuffer = await fetchAudioBufferFromUrl(bgmUrl);
      const diffs: AutoChartDifficulty[] = ['easy', 'normal', 'hard', 'expert'];
      const generatedLevels: SonolusLevelItem[] = [];
      const baseLevelCount = (
        group.variants?.[selectedSonolusVariantIdx]?.levels || group.levels
      ).length;

      for (const d of diffs) {
        const res = analyzeAudioAndGenerateChart(audioBuffer, {
          engine: 'sekai',
          difficulty: d,
          title: group.title,
          artist: group.artists,
          coverUrl: group.coverUrl,
          skinId: mods.skinId,
        });
        const levelName = `untitled_auto::${group.groupKey}::${d}`;
        untitledGeneratedChartsRef.current.set(levelName, {
          sekaiChart: res.sekaiChart,
          notes: res.notes,
          connectors: res.connectors,
          bpm: res.bpm,
        });
        generatedLevels.push({
          name: levelName,
          server: 'untitled',
          title: group.title,
          artists: group.artists,
          author: 'AI 自動生成',
          rating: res.rating,
          difficultyTag: d.toUpperCase(),
          coverUrl: group.coverUrl,
          bgmUrl,
          dataUrl: '',
          engineName: 'sekai',
        });
      }

      setUntitledAutoLevelsMap((prev) => ({
        ...prev,
        [group.groupKey]: generatedLevels,
      }));
      setSelectedSonolusDiffIdx(baseLevelCount);
    } catch (err) {
      setLaunchError(getErrMsg(err, '自動生成多難度失敗（可能是該外部音源跨網域限制）'));
    } finally {
      setGeneratingUntitledKey(null);
    }
  };

  const startSonolusPlay = async () => {
    if (!selectedSonolus || launchingRef.current) return;
    launchingRef.current = true;
    const mySeq = ++launchSeqRef.current;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunching(true);
      setLaunchError('');

      const autoGenerated = untitledGeneratedChartsRef.current.get(selectedSonolus.name);
      if (autoGenerated) {
        const audioBuffer = await fetchAudioBufferFromUrl(selectedSonolus.bgmUrl);
        if (mySeq !== launchSeqRef.current) return;
        launchPlaySession({
          kind: 'sekai',
          chart: autoGenerated.sekaiChart,
          audioBuffer,
          title: selectedSonolus.title,
          artist: selectedSonolus.artists,
          difficulty: `${selectedSonolus.difficultyTag} (自動) Lv.${selectedSonolus.rating}`,
          coverUrl: selectedSonolus.coverUrl,
          songKey: `sekai:level:${selectedSonolus.name}`,
          difficultyKey: makeSekaiDiffKey(
            undefined,
            selectedSonolus.title,
            selectedSonolus.difficultyTag
          ),
        });
        return;
      }

      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      const isDirectSus = selectedSonolus.dataUrl.endsWith('.txt');

      let parsed: ParsedSekaiChart;
      let audioRes: Response;

      if (isDirectSus) {
        const isDirectSekaiStorage =
          selectedSonolus.dataUrl.includes('storage.sekai.best') &&
          selectedSonolus.bgmUrl.includes('storage.sekai.best');
        const useBackendProxy = (!isStaticHost || hasCustomBackend) && !isDirectSekaiStorage;
        const chartFetchUrl = useBackendProxy
          ? apiUrl(`/api/proxy?url=${encodeURIComponent(selectedSonolus.dataUrl)}`)
          : selectedSonolus.dataUrl;
        const bgmFetchUrl = useBackendProxy
          ? apiUrl(`/api/proxy?url=${encodeURIComponent(selectedSonolus.bgmUrl)}`)
          : selectedSonolus.bgmUrl;
        let [chartRes, bgmRes] = await Promise.all([
          fetch(chartFetchUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' }),
          fetch(bgmFetchUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' }),
        ]);
        if ((!chartRes.ok || !bgmRes.ok) && hasCustomBackend && !useBackendProxy) {
          [chartRes, bgmRes] = await Promise.all([
            fetch(apiUrl(`/api/proxy?url=${encodeURIComponent(selectedSonolus.dataUrl)}`), {
              referrerPolicy: 'no-referrer',
              cache: 'no-store',
            }),
            fetch(apiUrl(`/api/proxy?url=${encodeURIComponent(selectedSonolus.bgmUrl)}`), {
              referrerPolicy: 'no-referrer',
              cache: 'no-store',
            }),
          ]);
        }
        if (!chartRes.ok) throw new Error(`無法下載世界企劃譜面資料（HTTP ${chartRes.status}）`);
        parsed = parseSusChart(await chartRes.text(), selectedSonolus.bgmOffsetSec || 0);
        audioRes = bgmRes;
      } else if (isStaticHost && !hasCustomBackend) {
        throw new Error(
          '此 Untitled 社群譜面檔案因第三方 CDN 跨網域限制（CORS），可點上方「AI 自動 4 難度」直接用音軌生成可遊玩譜面，或於設定填入代理網址'
        );
      } else {
        try {
          const [levelData, bgmRes] = await Promise.all([
            fetchJsonSafe<Parameters<typeof parseSonolusLevelData>[0]>(
              apiUrl(`/api/sonolus/leveldata?url=${encodeURIComponent(selectedSonolus.dataUrl)}`),
              '無法載入 Sonolus 譜面資料'
            ),
            fetch(apiUrl(`/api/proxy?url=${encodeURIComponent(selectedSonolus.bgmUrl)}`), {
              referrerPolicy: 'no-referrer',
            }),
          ]);
          parsed = parseSonolusLevelData(levelData);
          audioRes = bgmRes;
        } catch (err) {
          if (err instanceof BackendUnavailableError) {
            setIsStaticHost(true);
            throw new Error(
              '此 Untitled 原譜檔案需代理網址載入；您也可直接點「AI 自動 4 難度」用該歌曲音軌生成可遊玩版本'
            );
          }
          throw err;
        }
      }

      if (!audioRes.ok) throw new Error(`無法載入歌曲音訊（HTTP ${audioRes.status}）`);

      const audioArrayBuf = await audioRes.arrayBuffer();
      const audioBuffer = await rhythmAudio.decodeAudio(audioArrayBuf);
      if (mySeq !== launchSeqRef.current) return;

      launchPlaySession({
        kind: 'sekai',
        chart: parsed,
        audioBuffer,
        title: selectedSonolus.title,
        artist: selectedSonolus.artists,
        difficulty: `${selectedSonolus.difficultyTag} Lv.${selectedSonolus.rating}`,
        coverUrl: selectedSonolus.coverUrl,
        songKey: selectedSonolus.musicId ? `sekai:id:${selectedSonolus.musicId}` : `sekai:level:${selectedSonolus.name}`,
        difficultyKey: makeSekaiDiffKey(selectedSonolus.musicId, selectedSonolus.title, selectedSonolus.difficultyTag),
      });
    } catch (err) {
      if (mySeq === launchSeqRef.current) {
        setLaunchError(getErrMsg(err, '啟動譜面失敗'));
      }
    } finally {
      launchingRef.current = false;
      setLaunching(false);
    }
  };

  const openEditorFromOsu = async () => {
    if (!selectedOsuSet || launchingEditorRef.current) return;
    const targetDiff = unpackedDiffs[selectedUnpackedIdx];
    if (!targetDiff) {
      setLaunchError('請先等待歌曲音訊解析完成');
      return;
    }
    launchingEditorRef.current = true;
    const mySeq = ++launchSeqRef.current;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunchingEditor(true);
      setLaunchError('');

      const audioFile = targetDiff.audioFilename;
      const audioUrl = apiUrl(`/api/osu/file/${selectedOsuSet.id}?name=${encodeURIComponent(audioFile)}`);
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      let audioBufRaw: ArrayBuffer;
      if (isStaticHost && !hasCustomBackend) {
        audioBufRaw = await getStaticOsuFileBuffer(selectedOsuSet.id, audioFile);
      } else {
        const audioRes = await fetch(audioUrl, { referrerPolicy: 'no-referrer' });
        if (audioRes.status === 404) {
          setIsStaticHost(true);
          audioBufRaw = await getStaticOsuFileBuffer(selectedOsuSet.id, audioFile);
        } else {
          if (!audioRes.ok) throw new Error('無法取得該歌曲完整音訊');
          audioBufRaw = await audioRes.arrayBuffer();
        }
      }
      const audioBuffer = await rhythmAudio.decodeAudio(audioBufRaw);
      if (mySeq !== launchSeqRef.current) return;

      setEditorSession({
        song: {
          title: selectedOsuSet.title,
          artist: selectedOsuSet.artist,
          bpm: selectedOsuSet.bpm || 120,
          coverUrl: selectedOsuSet.coverUrl,
          audioSourceType: 'osu_set',
          audioSourceUrl: audioUrl,
          osuSetId: String(selectedOsuSet.id),
          osuAudioFilename: audioFile,
        },
        audioBuffer,
        initialEngine: 'sekai',
      });
    } catch (err) {
      if (mySeq === launchSeqRef.current) {
        setLaunchError(getErrMsg(err, '開啟製譜器失敗'));
      }
    } finally {
      launchingEditorRef.current = false;
      setLaunchingEditor(false);
    }
  };

  const openEditorFromSonolus = async () => {
    if (!selectedSonolus || launchingEditorRef.current) return;
    launchingEditorRef.current = true;
    const mySeq = ++launchSeqRef.current;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunchingEditor(true);
      setLaunchError('');

      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      const isDirectSekaiBgm = selectedSonolus.bgmUrl.includes('storage.sekai.best');
      const bgmFetchUrl =
        (isStaticHost && !hasCustomBackend) || isDirectSekaiBgm
          ? selectedSonolus.bgmUrl
          : apiUrl(`/api/proxy?url=${encodeURIComponent(selectedSonolus.bgmUrl)}`);
      let audioRes = await fetch(bgmFetchUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!audioRes.ok && bgmFetchUrl !== selectedSonolus.bgmUrl) {
        audioRes = await fetch(selectedSonolus.bgmUrl, {
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
        });
      }
      if (!audioRes.ok) throw new Error('無法載入歌曲音訊');
      const audioBuffer = await rhythmAudio.decodeAudio(await audioRes.arrayBuffer());
      if (mySeq !== launchSeqRef.current) return;

      const cachedAuto = untitledGeneratedChartsRef.current.get(selectedSonolus.name);

      setEditorSession({
        song: {
          title: selectedSonolus.title,
          artist: selectedSonolus.artists,
          bpm: cachedAuto?.bpm || 135,
          coverUrl: selectedSonolus.coverUrl,
          audioSourceType: 'sonolus_bgm',
          audioSourceUrl: selectedSonolus.bgmUrl,
        },
        audioBuffer,
        initialEngine: 'sekai',
        initialNotes: cachedAuto?.notes,
        initialConnectors: cachedAuto?.connectors,
      });
    } catch (err) {
      if (mySeq === launchSeqRef.current) {
        setLaunchError(getErrMsg(err, '開啟製譜器失敗'));
      }
    } finally {
      launchingEditorRef.current = false;
      setLaunchingEditor(false);
    }
  };

  const playCommunityChart = async (chartDoc: CommunityChartDoc) => {
    if (launchingRef.current) return;
    launchingRef.current = true;
    const mySeq = ++launchSeqRef.current;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunching(true);
      setCommunityError('');

      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      let audioBufRaw: ArrayBuffer | null = null;

      if (chartDoc.audioSourceType === 'osu_set' && chartDoc.osuSetId && chartDoc.osuAudioFilename) {
        if (isStaticHost && !hasCustomBackend) {
          audioBufRaw = await getStaticOsuFileBuffer(chartDoc.osuSetId, chartDoc.osuAudioFilename);
        } else {
          const audioRes = await fetch(
            apiUrl(`/api/osu/file/${chartDoc.osuSetId}?name=${encodeURIComponent(chartDoc.osuAudioFilename)}`)
          );
          if (audioRes.status === 404) {
            setIsStaticHost(true);
            audioBufRaw = await getStaticOsuFileBuffer(chartDoc.osuSetId, chartDoc.osuAudioFilename);
          } else {
            if (!audioRes.ok) throw new Error('無法讀取社群譜面音訊');
            audioBufRaw = await audioRes.arrayBuffer();
          }
        }
      } else {
        const useDirect = isStaticHost && !hasCustomBackend;
        const audioFetchUrl =
          !useDirect && chartDoc.audioSourceUrl.startsWith('http')
            ? apiUrl(`/api/proxy?url=${encodeURIComponent(chartDoc.audioSourceUrl)}`)
            : chartDoc.audioSourceUrl;
        let audioRes = await fetch(audioFetchUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' });
        if (!audioRes.ok && audioFetchUrl !== chartDoc.audioSourceUrl) {
          audioRes = await fetch(chartDoc.audioSourceUrl, { referrerPolicy: 'no-referrer', cache: 'no-store' });
        }
        if (!audioRes.ok) throw new Error('無法讀取社群譜面音訊');
        audioBufRaw = await audioRes.arrayBuffer();
      }

      const audioBuffer = await rhythmAudio.decodeAudio(audioBufRaw);
      if (mySeq !== launchSeqRef.current) return;

      void incrementCommunityPlayCount(chartDoc);

      if (chartDoc.engine === 'sekai') {
        const dedupedNotes = deduplicateSekaiNotes(
          chartDoc.notes.map((n) => ({
            id: n.id,
            timeMs: n.timeMs,
            beat: (n.timeMs / 60000) * (chartDoc.bpm || 120),
            lane: n.lane,
            size: n.size,
            kind: n.kind,
            critical: n.kind.startsWith('critical_'),
            flickDirection: n.flickDirection ?? 0,
            isHead: n.kind === 'slide_start' || n.kind === 'critical_slide_start',
            isTail:
              n.kind === 'slide_end' ||
              n.kind === 'critical_slide_end' ||
              n.kind === 'slide_end_flick' ||
              n.kind === 'critical_slide_end_flick',
          }))
        );
        const dedupedConnectors = deduplicateSekaiConnectors(
          (chartDoc.connectors || []).map((c) => ({
            ...c,
            ease: 'linear' as const,
          }))
        );
        const parsed: ParsedSekaiChart = {
          bgmOffsetMs: 0,
          bpm: chartDoc.bpm || 120,
          durationMs: chartDoc.durationMs,
          notes: dedupedNotes,
          connectors: dedupedConnectors,
          simLines: buildSekaiSimLines(dedupedNotes),
        };

        launchPlaySession({
          kind: 'sekai',
          chart: parsed,
          audioBuffer,
          title: chartDoc.title,
          artist: `${chartDoc.artist} · 製譜：${chartDoc.authorName}`,
          difficulty: `${chartDoc.difficultyLabel} Lv.${chartDoc.rating}`,
          coverUrl: chartDoc.coverUrl,
          songKey: `community:${chartDoc.chartId}`,
          difficultyKey: `community:${chartDoc.chartId}:${chartDoc.difficultyLabel}`,
        });
      } else {
        const skin = getSkinConfig(mods.skinId);
        const parsed: ParsedOsuBeatmap = {
          title: chartDoc.title,
          artist: chartDoc.artist,
          creator: chartDoc.authorName,
          version: chartDoc.difficultyLabel,
          audioFilename: chartDoc.osuAudioFilename || '',
          backgroundFilename: '',
          mode: 0,
          hp: 5,
          cs: 4,
          ar: 9,
          od: 8,
          sliderMultiplier: 1.4,
          sliderTickRate: 1,
          comboColors: skin.osu.comboColors,
          timingPoints: [
            {
              time: 0,
              beatLength: 60000 / (chartDoc.bpm || 120),
              meter: 4,
              uninherited: true,
              svMultiplier: 1,
            },
          ],
          hitObjects: chartDoc.notes.map((n, idx) => ({
            id: idx,
            x: n.lane,
            y: n.y ?? 192,
            time: n.timeMs,
            endTime: n.timeMs,
            type: 'circle',
            newCombo: idx % 4 === 0,
            comboColorIndex: Math.floor(idx / 4) % 4,
            comboNumber: (idx % 4) + 1,
            hitSound: 0,
          })),
          durationMs: chartDoc.durationMs,
        };
        launchPlaySession({
          kind: 'osu',
          beatmap: parsed,
          audioBuffer,
          coverUrl: chartDoc.coverUrl,
          songKey: `community:${chartDoc.chartId}`,
          difficultyKey: `community:${chartDoc.chartId}:${chartDoc.difficultyLabel}`,
        });
      }
    } catch (err) {
      if (mySeq === launchSeqRef.current) {
        setCommunityError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      launchingRef.current = false;
      setLaunching(false);
    }
  };

  const handleToggleLike = async (chartDoc: CommunityChartDoc) => {
    try {
      if (!user) {
        const signedIn = await signInWithGoogleSafe(auth, googleProvider);
        if (!signedIn) return;
      }
      const isLiked = likedIds.has(chartDoc.chartId);
      const nextLiked = await toggleCommunityLike(chartDoc, isLiked);
      setLikedIds((prev) => {
        const copy = new Set(prev);
        if (nextLiked) copy.add(chartDoc.chartId);
        else copy.delete(chartDoc.chartId);
        return copy;
      });
      setCommunityCharts((prev) =>
        prev.map((c) =>
          c.chartId === chartDoc.chartId
            ? { ...c, likesCount: Math.max(0, c.likesCount + (nextLiked ? 1 : -1)) }
            : c
        )
      );
    } catch (err) {
      setCommunityError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteOwnChart = async (chartId: string) => {
    try {
      await deleteCommunityChart(chartId);
      setCommunityCharts((prev) => prev.filter((c) => c.chartId !== chartId));
    } catch (err) {
      setCommunityError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleBuyOrEquipSkin = (skin: NoteSkinConfig | CustomSkinDoc, isCommunity = false) => {
    setSkinShopNotice(null);
    if (isSkinOwned(skin as NoteSkinConfig & { authorId?: string })) {
      setMods((m) => ({ ...m, skinId: skin.id }));
      const okMsg = `已套用造型「${skin.name}」`;
      setSkinShopNotice({ type: 'ok', text: okMsg });
      showAppToast('ok', okMsg);
      return;
    }
    if (wallet.coins < skin.price) {
      const errMsg = `金幣不足！還差 ${skin.price - wallet.coins} 金幣（多玩幾首歌曲即可賺取金幣）`;
      setSkinShopNotice({ type: 'err', text: errMsg });
      showAppToast('err', errMsg);
      return;
    }
    const nextWallet: SkinWallet = {
      coins: wallet.coins - skin.price,
      ownedSkinIds: Array.from(new Set([...wallet.ownedSkinIds, skin.id])),
    };
    persistWalletEverywhere(nextWallet);
    setMods((m) => ({ ...m, skinId: skin.id }));
    const buyMsg = `購買成功！已解鎖並裝備「${skin.name}」`;
    setSkinShopNotice({ type: 'ok', text: buyMsg });
    showAppToast('ok', buyMsg);
    if (isCommunity) {
      const cSkin = skin as CustomSkinDoc;
      void incrementSkinPurchaseCount(cSkin);
      setCommunitySkins((prev) =>
        prev.map((s) =>
          s.id === cSkin.id ? { ...s, purchasesCount: (s.purchasesCount || 0) + 1 } : s
        )
      );
    }
  };

  const handleSaveLocalSkin = (skin: CustomSkinDoc) => {
    setLocalCustomSkins((prev) => {
      const idx = prev.findIndex((s) => s.id === skin.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = skin;
        return copy;
      }
      return [skin, ...prev];
    });
    const nextWallet: SkinWallet = {
      ...wallet,
      ownedSkinIds: Array.from(new Set([...wallet.ownedSkinIds, skin.id])),
    };
    persistWalletEverywhere(nextWallet);
    setMods((m) => ({ ...m, skinId: skin.id }));
  };

  const handlePublishShopSkin = async (skin: CustomSkinDoc) => {
    // Always preserve the skin locally first so creators never lose work
    handleSaveLocalSkin(skin);
    const published = await publishCommunitySkin(skin);
    handleSaveLocalSkin(published);
    setCommunitySkins((prev) => [published, ...prev.filter((s) => s.id !== published.id)]);
    showAppToast(
      'ok',
      `「${published.name}」已上架至${getSkinTargetGameLabel(published.targetGame)}市集！`
    );
  };

  const handleDeleteSkin = async (skin: CustomSkinDoc, isCommunity: boolean) => {
    setLocalCustomSkins((prev) => prev.filter((s) => s.id !== skin.id));
    if (isCommunity) {
      try {
        await deleteCommunitySkin(skin.id);
        setCommunitySkins((prev) => prev.filter((s) => s.id !== skin.id));
      } catch (err) {
        setSkinShopNotice({
          type: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (mods.skinId === skin.id) {
      setMods((m) => ({ ...m, skinId: 'sekai-classic' }));
    }
  };

  const handleGameFinish = (result: PlayResult) => {
    const returnToEditor = activeSession?.returnToEditor;
    const sessionDifficultyKey = activeSession?.difficultyKey;
    const sessionSongKey = activeSession?.songKey;
    setActiveSession(null);
    if (returnToEditor) return; // Return cleanly back to editor after playtest

    const coinsEarned = calculateCoinsEarned(result);
    const enrichedResult: PlayResult = {
      ...result,
      coinsEarned,
      songKey: sessionSongKey,
      difficultyKey: sessionDifficultyKey,
    };

    const clearTier = computeClearTier(enrichedResult);
    if (clearTier !== 'none') {
      const diffClean = enrichedResult.difficulty.replace(/\s+Lv\.\d+.*$/i, '').trim();
      const titleKey =
        enrichedResult.engine === 'sekai'
          ? makeSekaiDiffKey(undefined, enrichedResult.title, diffClean)
          : enrichedResult.engine === 'taiko'
            ? makeTaikoDiffKey(undefined, enrichedResult.title, diffClean)
            : makeOsuDiffKey(undefined, enrichedResult.title, diffClean);
      const keysToUpdate = [titleKey];
      if (sessionDifficultyKey) keysToUpdate.push(sessionDifficultyKey);
      if (sessionSongKey && sessionSongKey.startsWith('sekai:level:')) {
        keysToUpdate.push(sessionSongKey);
      }
      setClearRecords((prev) => mergeClearRecord(prev, keysToUpdate, clearTier));
    }

    if (coinsEarned > 0) {
      setWallet((prevWallet) => {
        const nextWallet: SkinWallet = {
          ...prevWallet,
          coins: prevWallet.coins + coinsEarned,
        };
        if (user) {
          void saveUserWallet(user.uid, user.displayName || 'Player', nextWallet).catch(() => {});
        }
        return nextWallet;
      });
    }

    setLastResult(enrichedResult);
    setHistory((prev) => {
      const next = [enrichedResult, ...prev].slice(0, 40);
      try {
        localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleRetryFromResult = () => {
    stopPreview();
    setLastResult(null);
    if (lastLaunchedSessionRef.current) {
      launchPlaySession(lastLaunchedSessionRef.current);
      return;
    }
    if ((engine === 'osu' || engine === 'taiko') && selectedOsuSet) {
      void startOsuPlay();
    } else if (engine === 'sekai' && selectedSonolus) {
      void startSonolusPlay();
    }
  };

  const activeSkinConfig = getSkinConfig(mods.skinId, [...localCustomSkins, ...communitySkins]);
  const activeSkinUi = getSkinUiTheme(activeSkinConfig);

  useEffect(() => {
    document.documentElement.style.backgroundColor = activeSkinUi.bgBase;
    document.body.style.backgroundColor = activeSkinUi.bgBase;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', activeSkinUi.bgBase);
  }, [activeSkinUi.bgBase]);

  const cdItems: HalfCdSongItem[] = React.useMemo(() => {
    if (engine === 'osu' || engine === 'taiko') {
      return osuGroups.map((group) => {
        const set = group.variants[0];
        const minStar = set.beatmaps[0]?.stars ?? 0;
        const maxStar = set.beatmaps[set.beatmaps.length - 1]?.stars ?? 0;
        const versionHint = group.variants.length > 1 ? ` · ${group.variants.length} 位歌手/版本` : '';
        return {
          id: group.groupKey,
          title: group.title,
          artist:
            group.variants.length > 1
              ? `${set.artist} 等 ${group.variants.length} 個版本`
              : set.artist,
          metaText: `${Math.round(set.bpm)} BPM · ★${minStar.toFixed(1)}–${maxStar.toFixed(1)}${versionHint}`,
          badgeText: set.creator,
          coverUrl: set.coverUrl,
          proxyCover: false,
          previewUrl: set.previewUrl,
          diamonds:
            engine === 'taiko'
              ? getTaikoDiamonds(set, clearRecords, history)
              : getOsuDiamonds(set, clearRecords, history),
        };
      });
    }
    const useProxy = !isStaticHost || Boolean(customApiBase || ENV_API_BASE);
    return sonolusGroups.map((group) => {
      const minLv = Math.min(...group.levels.map((l) => l.rating || 0));
      const maxLv = Math.max(...group.levels.map((l) => l.rating || 0));
      const vocalCount = group.vocals?.length || group.variants?.length || 0;
      const vocalHint = vocalCount > 1 ? ` · ${vocalCount} 種音源` : '';
      return {
        id: group.groupKey,
        title: group.title,
        artist: group.artists,
        metaText:
          group.levels.length > 1
            ? `Lv.${minLv}–${maxLv} · ${group.levels.length} 難度${vocalHint}`
            : `${group.levels[0].difficultyTag} · Lv.${group.levels[0].rating}${vocalHint}`,
        badgeText: group.author || 'SEKAI',
        coverUrl: group.coverUrl,
        proxyCover: useProxy && !group.coverUrl.includes('storage.sekai.best'),
        previewUrl: group.bgmUrl,
        diamonds: getSonolusDiamonds(group.levels, clearRecords, history),
      };
    });
  }, [engine, osuGroups, sonolusGroups, isStaticHost, customApiBase, clearRecords, history]);

  const activeCdIndex = React.useMemo(() => {
    if (engine === 'osu' || engine === 'taiko') {
      const idx = osuGroups.findIndex(
        (g) =>
          g.groupKey === selectedOsuGroup?.groupKey ||
          g.variants.some((v) => v.id === selectedOsuSet?.id)
      );
      return idx >= 0 ? idx : 0;
    }
    const idx = sonolusGroups.findIndex((g) => g.groupKey === selectedSonolusGroup?.groupKey);
    return idx >= 0 ? idx : 0;
  }, [engine, osuGroups, selectedOsuGroup, selectedOsuSet, sonolusGroups, selectedSonolusGroup]);

  const localSongGroups = React.useMemo(() => {
    const map = new Map<string, LocalChartRecord[]>();
    for (const rec of localCharts) {
      const arr = map.get(rec.songKey) || [];
      arr.push(rec);
      map.set(rec.songKey, arr);
    }
    return Array.from(map.entries()).map(([songKey, diffs]) => {
      const sorted = [...diffs].sort((a, b) => a.rating - b.rating);
      return {
        songKey,
        primary: sorted[0],
        diffs: sorted,
      };
    });
  }, [localCharts]);

  // 1. Active Gameplay Canvas
  if (activeSession?.kind === 'osu') {
    return (
      <OsuCanvas
        key={activeSession.sessionId ?? 'osu'}
        beatmap={activeSession.beatmap}
        audioBuffer={activeSession.audioBuffer}
        coverUrl={activeSession.coverUrl}
        mods={mods}
        onUpdateAudioOffset={(nextOffset) =>
          setMods((m) => ({ ...m, audioOffsetMs: nextOffset }))
        }
        onFinish={handleGameFinish}
        onExit={() => {
          launchSeqRef.current += 1;
          setActiveSession(null);
        }}
      />
    );
  }

  if (activeSession?.kind === 'taiko') {
    return (
      <TaikoCanvas
        key={activeSession.sessionId ?? 'taiko'}
        beatmap={activeSession.beatmap}
        audioBuffer={activeSession.audioBuffer}
        coverUrl={activeSession.coverUrl}
        mods={mods}
        skinConfig={activeSkinConfig}
        onUpdateAudioOffset={(nextOffset) =>
          setMods((m) => ({ ...m, audioOffsetMs: nextOffset }))
        }
        onToggleHaptics={(enabled) =>
          setMods((m) => ({ ...m, hapticsEnabled: enabled }))
        }
        onFinish={handleGameFinish}
        onExit={() => {
          launchSeqRef.current += 1;
          setActiveSession(null);
        }}
      />
    );
  }

  if (activeSession?.kind === 'sekai') {
    return (
      <SekaiCanvas
        key={activeSession.sessionId ?? 'sekai'}
        chart={activeSession.chart}
        audioBuffer={activeSession.audioBuffer}
        title={activeSession.title}
        artist={activeSession.artist}
        difficulty={activeSession.difficulty}
        coverUrl={activeSession.coverUrl}
        mods={mods}
        onUpdateAudioOffset={(nextOffset) =>
          setMods((m) => ({ ...m, audioOffsetMs: nextOffset }))
        }
        onFinish={handleGameFinish}
        onExit={() => {
          launchSeqRef.current += 1;
          setActiveSession(null);
        }}
      />
    );
  }

  const resolveLocalAudioBuffer = async (rec: LocalChartRecord): Promise<AudioBuffer> => {
    if (rec.audioKey) {
      const raw = await loadLocalAudioBlob(rec.audioKey);
      if (raw) {
        return rhythmAudio.decodeAudio(raw);
      }
    }
    if (rec.osuSetId && rec.osuAudioFilename) {
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      if (isStaticHost && !hasCustomBackend) {
        const buf = await getStaticOsuFileBuffer(rec.osuSetId, rec.osuAudioFilename);
        return rhythmAudio.decodeAudio(buf);
      }
      const res = await fetch(
        apiUrl(`/api/osu/file/${rec.osuSetId}?name=${encodeURIComponent(rec.osuAudioFilename)}`)
      );
      if (!res.ok) throw new Error('無法讀取此譜面關聯的音訊檔');
      return rhythmAudio.decodeAudio(await res.arrayBuffer());
    }
    if (rec.audioUrl) {
      return fetchAudioBufferFromUrl(rec.audioUrl);
    }
    throw new Error('找不到此譜面的本機或網路音訊來源');
  };

  const playLocalRecord = async (rec: LocalChartRecord) => {
    if (launchingRef.current) return;
    launchingRef.current = true;
    const mySeq = ++launchSeqRef.current;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunching(true);
      setLocalNotice('');
      const audioBuffer = await resolveLocalAudioBuffer(rec);
      if (mySeq !== launchSeqRef.current) return;

      if (rec.format === 'osu_raw' && rec.rawText) {
        const beatmap = parseOsuBeatmap(rec.rawText);
        launchPlaySession({
          kind: 'osu',
          beatmap,
          audioBuffer,
          coverUrl: rec.coverUrl,
          songKey: rec.songKey,
          difficultyKey: makeOsuDiffKey(undefined, rec.title, rec.difficultyLabel),
        });
        return;
      }
      if (rec.format === 'sus_raw' && rec.rawText) {
        const parsed = parseSusChart(rec.rawText, rec.bgmOffsetSec || 0);
        launchPlaySession({
          kind: 'sekai',
          chart: parsed,
          audioBuffer,
          title: rec.title,
          artist: rec.artist,
          difficulty: `${rec.difficultyLabel} Lv.${rec.rating}`,
          coverUrl: rec.coverUrl,
          songKey: rec.songKey,
          difficultyKey: makeSekaiDiffKey(undefined, rec.title, rec.difficultyLabel),
        });
        return;
      }
      if (rec.format === 'sonolus_raw' && rec.rawText) {
        const parsed = parseSonolusLevelData(JSON.parse(rec.rawText));
        launchPlaySession({
          kind: 'sekai',
          chart: parsed,
          audioBuffer,
          title: rec.title,
          artist: rec.artist,
          difficulty: `${rec.difficultyLabel} Lv.${rec.rating}`,
          coverUrl: rec.coverUrl,
          songKey: rec.songKey,
          difficultyKey: makeSekaiDiffKey(undefined, rec.title, rec.difficultyLabel),
        });
        return;
      }

      const notes = rec.notes || [];
      const connectors = rec.connectors || [];
      if (rec.engine === 'sekai') {
        const dedupedNotes = deduplicateSekaiNotes(
          notes.map((n) => ({
            id: n.id,
            timeMs: n.timeMs,
            beat: (n.timeMs / 60000) * (rec.bpm || 120),
            lane: n.lane,
            size: n.size,
            kind: n.kind,
            critical: n.kind.startsWith('critical_'),
            flickDirection: n.flickDirection ?? 0,
            isHead: n.kind === 'slide_start' || n.kind === 'critical_slide_start',
            isTail:
              n.kind === 'slide_end' ||
              n.kind === 'critical_slide_end' ||
              n.kind === 'slide_end_flick' ||
              n.kind === 'critical_slide_end_flick',
          }))
        );
        const dedupedConnectors = deduplicateSekaiConnectors(
          connectors.map((c) => ({ ...c, ease: 'linear' as const }))
        );
        const parsed: ParsedSekaiChart = {
          bgmOffsetMs: 0,
          bpm: rec.bpm || 120,
          durationMs: rec.durationMs,
          notes: dedupedNotes,
          connectors: dedupedConnectors,
          simLines: buildSekaiSimLines(dedupedNotes),
        };
        launchPlaySession({
          kind: 'sekai',
          chart: parsed,
          audioBuffer,
          title: rec.title,
          artist: rec.artist,
          difficulty: `${rec.difficultyLabel} Lv.${rec.rating}`,
          coverUrl: rec.coverUrl,
          songKey: rec.songKey,
          difficultyKey: makeSekaiDiffKey(undefined, rec.title, rec.difficultyLabel),
        });
      } else {
        const skin = getSkinConfig(mods.skinId);
        const parsed: ParsedOsuBeatmap = {
          title: rec.title,
          artist: rec.artist,
          creator: 'Local Custom',
          version: rec.difficultyLabel,
          audioFilename: '',
          backgroundFilename: '',
          mode: 0,
          hp: 5,
          cs: 4,
          ar: 8.5,
          od: 7,
          sliderMultiplier: 1.4,
          sliderTickRate: 1,
          comboColors: skin.osu.comboColors,
          timingPoints: [
            {
              time: 0,
              beatLength: 60000 / (rec.bpm || 120),
              meter: 4,
              uninherited: true,
              svMultiplier: 1,
            },
          ],
          hitObjects: notes.map((n, idx) => ({
            id: idx,
            x: n.lane,
            y: n.y ?? 192,
            time: n.timeMs,
            endTime: n.timeMs,
            type: 'circle',
            newCombo: idx % 4 === 0,
            comboColorIndex: Math.floor(idx / 4) % 4,
            comboNumber: (idx % 4) + 1,
            hitSound: 0,
          })),
          durationMs: rec.durationMs,
        };
        launchPlaySession({
          kind: 'osu',
          beatmap: parsed,
          audioBuffer,
          coverUrl: rec.coverUrl,
          songKey: rec.songKey,
          difficultyKey: makeOsuDiffKey(undefined, rec.title, rec.difficultyLabel),
        });
      }
    } catch (err) {
      if (mySeq === launchSeqRef.current) {
        setLocalNotice(getErrMsg(err, '啟動本機譜面失敗'));
      }
    } finally {
      launchingRef.current = false;
      setLaunching(false);
    }
  };

  const editLocalRecord = async (rec: LocalChartRecord) => {
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLocalBusyKey(rec.id);
      const audioBuffer = await resolveLocalAudioBuffer(rec);
      let initialNotes = rec.notes;
      let initialConnectors = rec.connectors;
      if ((!initialNotes || initialNotes.length === 0) && rec.format === 'sus_raw' && rec.rawText) {
        const parsed = parseSusChart(rec.rawText, rec.bgmOffsetSec || 0);
        initialNotes = parsed.notes.map((n) => ({
          id: n.id,
          timeMs: n.timeMs,
          lane: n.lane,
          size: n.size,
          kind: n.kind,
          flickDirection: n.flickDirection,
        }));
        initialConnectors = parsed.connectors.map((c) => ({
          headId: c.headId,
          tailId: c.tailId,
          headTimeMs: c.headTimeMs,
          tailTimeMs: c.tailTimeMs,
          headLane: c.headLane,
          tailLane: c.tailLane,
          headSize: c.headSize,
          tailSize: c.tailSize,
          critical: c.critical,
        }));
      }
      setEditorSession({
        song: {
          title: rec.title,
          artist: rec.artist,
          bpm: rec.bpm || 120,
          coverUrl: rec.coverUrl,
          audioSourceType: rec.osuSetId
            ? 'osu_set'
            : rec.audioUrl
              ? 'sonolus_bgm'
              : 'url',
          audioSourceUrl: rec.audioUrl || '',
          osuSetId: rec.osuSetId,
          osuAudioFilename: rec.osuAudioFilename,
          isLocalAudio: Boolean(rec.audioKey),
        },
        audioBuffer,
        initialEngine: rec.engine,
        initialNotes,
        initialConnectors,
      });
    } catch (err) {
      setLocalNotice(getErrMsg(err, '開啟編輯器失敗'));
    } finally {
      setLocalBusyKey(null);
    }
  };

  const generateAllDiffsForLocalGroup = async (groupSongKey: string, sample: LocalChartRecord) => {
    try {
      setLocalBusyKey(groupSongKey);
      setLocalNotice('');
      const audioBuffer = await resolveLocalAudioBuffer(sample);
      const diffs: AutoChartDifficulty[] = ['easy', 'normal', 'hard', 'expert'];
      const records: LocalChartRecord[] = diffs.map((d, idx) => {
        const res = analyzeAudioAndGenerateChart(audioBuffer, {
          engine: sample.engine,
          difficulty: d,
          title: sample.title,
          artist: sample.artist,
          coverUrl: sample.coverUrl,
          skinId: mods.skinId,
        });
        return {
          id: `${groupSongKey}_auto_${sample.engine}_${d}`,
          songKey: groupSongKey,
          source: 'generated',
          engine: sample.engine,
          title: sample.title,
          artist: sample.artist,
          difficultyLabel: res.difficultyLabel,
          rating: res.rating,
          bpm: res.bpm,
          coverUrl: sample.coverUrl,
          durationMs: Math.round(audioBuffer.duration * 1000),
          audioKey: sample.audioKey,
          audioUrl: sample.audioUrl,
          osuSetId: sample.osuSetId,
          osuAudioFilename: sample.osuAudioFilename,
          format: 'compact',
          notes: res.notes,
          connectors: res.connectors,
          createdAt: Date.now() + idx,
        };
      });
      await saveLocalChartRecords(records);
      await refreshLocalCharts();
      setSelectedLocalDiffBySong((prev) => ({ ...prev, [groupSongKey]: records[1].id }));
      setLocalNotice(`已為「${sample.title}」生成 EASY / NORMAL / HARD / EXPERT 4 種難度！`);
    } catch (err) {
      setLocalNotice(getErrMsg(err, '自動生成多難度失敗'));
    } finally {
      setLocalBusyKey(null);
    }
  };

  // 2. Active Play-to-Chart Editor
  if (editorSession) {
    return (
      <ChartEditor
        song={editorSession.song}
        audioBuffer={editorSession.audioBuffer}
        initialEngine={editorSession.initialEngine}
        initialNotes={editorSession.initialNotes}
        initialConnectors={editorSession.initialConnectors}
        skinUi={activeSkinUi}
        mods={mods}
        user={user}
        onPlayTestSekai={(chart, title, artist, diff) => {
          launchPlaySession({
            kind: 'sekai',
            chart,
            audioBuffer: editorSession.audioBuffer,
            title,
            artist,
            difficulty: diff,
            coverUrl: editorSession.song.coverUrl,
            returnToEditor: true,
          });
        }}
        onPlayTestOsu={(beatmap) => {
          launchPlaySession({
            kind: 'osu',
            beatmap,
            audioBuffer: editorSession.audioBuffer,
            coverUrl: editorSession.song.coverUrl,
            returnToEditor: true,
          });
        }}
        onSaveLocalChart={async (payload) => {
          const songKey = `custom_${payload.title.toLowerCase().replace(/\s+/g, '_')}_${Math.round(editorSession.audioBuffer.duration)}`;
          let audioKey: string | undefined;
          if (editorSession.song.isLocalAudio) {
            audioKey = `audio_${songKey}`;
            const existingAudio = await loadLocalAudioBlob(audioKey).catch(() => null);
            if (!existingAudio) {
              const wavBuf = encodeAudioBufferToWavBuffer(editorSession.audioBuffer);
              await saveLocalAudioBlob(audioKey, wavBuf, 'audio/wav');
            }
          }
          const rec: LocalChartRecord = {
            id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            songKey,
            source: 'custom',
            engine: payload.engine,
            title: payload.title,
            artist: payload.artist,
            difficultyLabel: payload.difficultyLabel,
            rating: payload.rating,
            bpm: payload.bpm,
            coverUrl: editorSession.song.coverUrl,
            durationMs: payload.durationMs,
            audioKey,
            audioUrl: editorSession.song.audioSourceUrl || undefined,
            osuSetId: editorSession.song.osuSetId,
            osuAudioFilename: editorSession.song.osuAudioFilename,
            format: 'compact',
            notes: payload.notes,
            connectors: payload.connectors,
            createdAt: Date.now(),
          };
          await saveLocalChartRecord(rec);
          await refreshLocalCharts();
          setEditorSession(null);
          setActiveTab('local');
          setLocalNotice(`已將自製譜面「${payload.title} · ${payload.difficultyLabel}」儲存至匯入/自製分類！`);
        }}
        onPublished={() => {
          setEditorSession(null);
          setActiveTab('community');
          void loadCommunity();
        }}
        onExit={() => setEditorSession(null)}
      />
    );
  }

  const handleCdSelectIndex = (idx: number) => {
    if (engine === 'osu' || engine === 'taiko') {
      const target = osuGroups[idx];
      if (target) handleSelectOsuGroup(target, false);
    } else {
      const target = sonolusGroups[idx];
      if (target) handleSelectSonolusGroup(target);
    }
  };

  const quickSearchPresets =
    engine === 'sekai'
      ? ['初音未來', '宵崎奏', '曉山瑞希', '千本桜', '天ノ弱', 'アイドル']
      : engine === 'taiko'
        ? ['太鼓', 'YOASOBI', 'VOCALOID', 'Anime', 'Touhou', 'Namco']
        : ['YOASOBI', 'Ado', 'Vocaloid', 'Touhou', 'Camellia', 'Kenshi'];

  return (
    <div
      className="fixed-app-screen text-slate-100 flex flex-col overflow-hidden transition-[background] duration-300"
      style={{
        backgroundColor: activeSkinUi.bgBase,
        background: activeSkinUi.bgGradient,
      }}
    >
      <SkinAtmosphereLayer
        themeStyle={activeSkinConfig.themeStyle}
        bgMode={activeSkinConfig.bgMode}
        assets={activeSkinConfig.assets}
      />

      {/* Top Bar */}
      <header
        className="relative z-20 shrink-0 border-b backdrop-blur-2xl px-safe transition-colors duration-300"
        style={{
          backgroundColor: activeSkinUi.headerBg,
          borderColor: activeSkinUi.borderColor,
        }}
      >
        <div className="max-w-7xl mx-auto px-2.5 sm:px-5 h-12 sm:h-14 compact-landscape:h-11 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}icon.png`}
              alt="Osega"
              className="w-7 h-7 sm:w-8 sm:h-8 compact-landscape:w-6 compact-landscape:h-6 rounded-[9px] shadow-sm border object-cover"
              style={{ borderColor: activeSkinUi.borderColor }}
            />
            <span className="hidden xl:inline font-display text-base lg:text-lg font-black tracking-tight text-white whitespace-nowrap">
              Osega
            </span>
          </div>

          <nav
            aria-label="主導覽"
            className="hidden wide:flex flex-1 min-w-0 overflow-x-auto no-scrollbar items-center"
          >
            <div className="mx-auto flex items-center gap-1.5 sm:gap-2 px-1">
              {(
                [
                  {
                    key: 'sekai',
                    label: 'SEKAI',
                    icon: Music,
                    active: activeTab === 'library' && engine === 'sekai',
                    color: '#FFFFFF',
                    badge: 0,
                    onClick: () => {
                      setEngine('sekai');
                      setActiveTab('library');
                    },
                  },
                  {
                    key: 'osu',
                    label: 'osu!',
                    icon: Disc3,
                    active: activeTab === 'library' && engine === 'osu',
                    color: '#FFFFFF',
                    badge: 0,
                    onClick: () => {
                      setEngine('osu');
                      setActiveTab('library');
                    },
                  },
                  {
                    key: 'taiko',
                    label: '太鼓',
                    icon: Drum,
                    active: activeTab === 'library' && engine === 'taiko',
                    color: '#FFFFFF',
                    badge: 0,
                    onClick: () => {
                      setEngine('taiko');
                      setActiveTab('library');
                    },
                  },
                  {
                    key: 'local',
                    label: '本機',
                    icon: FolderOpen,
                    active: activeTab === 'local',
                    color: '#FFFFFF',
                    badge: localSongGroups.length,
                    onClick: () => setActiveTab('local'),
                  },
                  {
                    key: 'community',
                    label: '社群',
                    icon: Globe2,
                    active: activeTab === 'community',
                    color: '#FFFFFF',
                    badge: 0,
                    onClick: () => setActiveTab('community'),
                  },
                  {
                    key: 'history',
                    label: '紀錄',
                    icon: Trophy,
                    active: activeTab === 'history',
                    color: '#FFFFFF',
                    badge: 0,
                    onClick: () => setActiveTab('history'),
                  },
                  {
                    key: 'settings',
                    label: '設定',
                    icon: SlidersHorizontal,
                    active: activeTab === 'settings',
                    color: '#FFFFFF',
                    badge: 0,
                    onClick: () => setActiveTab('settings'),
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={item.active ? 'page' : undefined}
                    className={`native-tap relative h-8 px-2.5 rounded-[8px] transition-colors shrink-0 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                      item.active
                        ? 'bg-white/[0.14] text-white font-semibold'
                        : 'text-[#8E8E93] hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="hidden lg:inline">{item.label}</span>
                    {item.badge > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white/80" />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSkinPickerOpen(true)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] bg-white/[0.07] hover:bg-white/[0.14] text-white/90 flex items-center justify-center transition-colors shrink-0"
              title="外觀"
              aria-label="外觀"
            >
              <Palette className="w-4 h-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="h-8 sm:h-9 px-2.5 rounded-[10px] bg-white/[0.07] hover:bg-white/[0.14] text-xs font-mono-num font-semibold text-white/90 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              title="設定"
              aria-label={`金幣 ${wallet.coins}`}
            >
              <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{wallet.coins}</span>
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="w-9 h-8 sm:w-9 sm:h-9 compact-landscape:w-8 compact-landscape:h-8 rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 flex items-center justify-center transition-colors shrink-0"
              title={isFullscreen ? '退出全螢幕' : '切換全螢幕'}
              aria-label={isFullscreen ? '退出全螢幕' : '切換全螢幕'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4 text-teal-300" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            {authReady && (
              <button
                type="button"
                onClick={() => {
                  if (user) {
                    void signOut(auth)
                      .then(() => showAppToast('info', '已登出 Google 帳號'))
                      .catch((err) =>
                        showAppToast('err', err instanceof Error ? err.message : String(err))
                      );
                  } else {
                    void signInWithGoogleSafe(auth, googleProvider)
                      .then((signedUser) => {
                        if (signedUser) {
                          showAppToast(
                            'ok',
                            `已登入 Google：${signedUser.displayName || signedUser.email || 'Player'}`
                          );
                        }
                      })
                      .catch((err) => {
                        const msg = err instanceof Error ? err.message : String(err);
                        setSkinShopNotice({ type: 'err', text: msg });
                        showAppToast('err', msg);
                      });
                  }
                }}
                className="relative w-9 h-8 sm:w-9 sm:h-9 compact-landscape:w-8 compact-landscape:h-8 rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 flex items-center justify-center transition-colors shrink-0"
                title={user ? `${user.displayName || '已登入'}（點擊登出）` : 'Google 登入'}
                aria-label={user ? '登出 Google 帳號' : 'Google 登入'}
              >
                {user ? (
                  <>
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'User'}
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-lg object-cover"
                      />
                    ) : (
                      <LogOut className="w-4 h-4 text-slate-200" />
                    )}
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#080C12]" />
                  </>
                ) : (
                  <LogIn className="w-4 h-4 text-teal-400" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="w-9 h-8 sm:w-9 sm:h-9 compact-landscape:w-8 compact-landscape:h-8 rounded-xl bg-white/10 hover:bg-white/15 text-white flex items-center justify-center transition-colors shrink-0"
              title="匯入譜面 / 音樂"
              aria-label="匯入譜面 / 音樂"
            >
              <Upload className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {appToast && (
        <div className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,460px)] pointer-events-auto">
          <div
            style={{
              backgroundColor: activeSkinUi.surfaceElevated,
              borderRadius: activeSkinUi.radiusButton,
            }}
            className={`px-3.5 py-2.5 border backdrop-blur-xl shadow-2xl text-xs flex items-center justify-between gap-2.5 ${
              appToast.type === 'ok'
                ? 'border-teal-400/50 text-teal-200'
                : appToast.type === 'err'
                  ? 'border-rose-400/50 text-rose-200'
                  : 'border-white/20 text-slate-100'
            }`}
          >
            <span className="leading-snug">{appToast.text}</span>
            <button
              type="button"
              onClick={() => setAppToast(null)}
              className="shrink-0 p-1 rounded-lg hover:bg-white/10 text-current opacity-75 hover:opacity-100"
              aria-label="關閉提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="relative z-10 flex-1 min-h-0 overflow-hidden max-w-7xl w-full mx-auto px-3 sm:px-6 px-safe pt-2 sm:pt-3.5 compact-landscape:pt-1.5 pb-0 wide:pb-3 lg:pb-5 flex flex-col">
        {/* === IMPORTED & USER-CREATED LOCAL LIBRARY TAB === */}
        {activeTab === 'local' && (
          <section className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-0.5 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  本機譜面
                </h1>
                <p className="text-xs text-[#8E8E93] mt-0.5">
                  匯入 .osz / .sus / 音訊與個人創作
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImport(true)}
                  style={{
                    backgroundColor: activeSkinUi.accentPrimary,
                    color: activeSkinUi.accentOnPrimary,
                    borderRadius: activeSkinUi.radiusButton,
                  }}
                  className="native-tap h-10 px-4 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  匯入
                </button>
              </div>
            </div>

            {localNotice && (
              <div
                style={{ borderColor: `${activeSkinUi.accentPrimary}55` }}
                className="bg-teal-500/10 border rounded-2xl px-4 py-2.5 text-xs text-teal-200 flex items-center justify-between gap-2"
              >
                <span>{localNotice}</span>
                <button
                  type="button"
                  onClick={() => setLocalNotice('')}
                  className="text-slate-400 hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {localSongGroups.length === 0 ? (
              <div
                style={{
                  backgroundColor: activeSkinUi.surfaceBg,
                  borderColor: activeSkinUi.borderColor,
                  borderRadius: activeSkinUi.radiusCard,
                }}
                className="border p-10 text-center space-y-3"
              >
                <FolderOpen
                  className="w-9 h-9 mx-auto"
                  style={{ color: activeSkinUi.accentPrimary }}
                />
                <div className="text-sm font-semibold text-white">尚無本機譜面</div>
                <p className="text-xs text-[#8E8E93] max-w-xs mx-auto">
                  支援 .osz、.sus 與音訊檔匯入
                </p>
                <button
                  type="button"
                  onClick={() => setShowImport(true)}
                  style={{
                    backgroundColor: activeSkinUi.accentPrimary,
                    color: activeSkinUi.accentOnPrimary,
                    borderRadius: activeSkinUi.radiusButton,
                  }}
                  className="native-tap h-10 px-5 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  立即匯入或自製
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {localSongGroups.map(({ songKey, primary, diffs }) => {
                  const chosenId = selectedLocalDiffBySong[songKey];
                  const activeDiff = diffs.find((d) => d.id === chosenId) || diffs[0];
                  const isBusy = localBusyKey === songKey || localBusyKey === activeDiff.id;
                  return (
                    <div
                      key={songKey}
                      style={{
                        backgroundColor: activeSkinUi.surfaceBg,
                        borderColor: activeSkinUi.borderColor,
                        borderRadius: activeSkinUi.radiusCard,
                      }}
                      className="backdrop-blur-xl border p-3.5 flex flex-col gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <CoverImage
                          src={primary.coverUrl || STAGE_BG}
                          alt={primary.title}
                          proxy={false}
                          className="w-14 h-14 rounded-[14px] object-cover shrink-0 border border-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                primary.engine === 'sekai'
                                  ? 'bg-teal-500/20 text-teal-300'
                                  : 'bg-pink-500/20 text-pink-300'
                              }`}
                            >
                              {primary.engine === 'sekai' ? 'SEKAI' : 'osu!'}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {primary.source === 'imported'
                                ? '本地匯入'
                                : primary.source === 'generated'
                                  ? '自動生譜'
                                  : '自製創作'}
                            </span>
                          </div>
                          <h3 className="font-display font-bold text-sm text-white truncate mt-0.5">
                            {primary.title}
                          </h3>
                          <p className="text-xs text-slate-400 truncate">
                            {primary.artist} · {primary.bpm} BPM
                          </p>
                        </div>
                      </div>

                      {/* Difficulty Picker Row */}
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {diffs.map((d) => {
                          const isSel = d.id === activeDiff.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() =>
                                setSelectedLocalDiffBySong((prev) => ({
                                  ...prev,
                                  [songKey]: d.id,
                                }))
                              }
                              style={
                                isSel
                                  ? {
                                      backgroundColor: `${activeSkinUi.accentPrimary}26`,
                                      borderColor: activeSkinUi.accentPrimary,
                                      color: '#FFFFFF',
                                    }
                                  : undefined
                              }
                              className={`native-tap h-7 px-2.5 rounded-lg border text-[11px] font-bold shrink-0 whitespace-nowrap ${
                                isSel
                                  ? ''
                                  : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:text-white'
                              }`}
                            >
                              {d.difficultyLabel} Lv.{d.rating}
                            </button>
                          );
                        })}
                      </div>

                      {/* Song Action Dock */}
                      <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.07]">
                        <button
                          type="button"
                          disabled={launching || isBusy}
                          onClick={() => void playLocalRecord(activeDiff)}
                          style={{
                            backgroundColor:
                              activeDiff.engine === 'sekai'
                                ? activeSkinUi.accentPrimary
                                : activeSkinUi.accentSecondary,
                            color:
                              activeDiff.engine === 'sekai'
                                ? activeSkinUi.accentOnPrimary
                                : '#FFFFFF',
                            borderRadius: activeSkinUi.radiusButton,
                          }}
                          className="native-tap flex-1 h-9 disabled:opacity-45 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          {launching ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current" />
                          )}
                          遊玩
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void editLocalRecord(activeDiff)}
                          title="在編輯器開啟調整"
                          className="native-tap h-9 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          編輯
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void generateAllDiffsForLocalGroup(songKey, primary)}
                          title="自動生成 EASY / NORMAL / HARD / EXPERT 4 種難度"
                          className="native-tap h-9 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-teal-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          {localBusyKey === songKey ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" />
                          )}
                          多難度
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            if (diffs.length > 1) {
                              await deleteLocalChartRecord(activeDiff.id);
                            } else {
                              await deleteLocalSongGroup(songKey);
                            }
                            await refreshLocalCharts();
                          }}
                          title={diffs.length > 1 ? '刪除此難度' : '刪除此曲目'}
                          className="native-tap h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.05] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* === COMMUNITY CHARTS TAB === */}
        {activeTab === 'community' && (
          <section className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-0.5 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  社群譜面
                </h1>
                <p className="text-xs text-[#8E8E93] mt-0.5">
                  玩家自製上傳譜面
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadCommunity()}
                  className="native-tap h-10 px-3.5 rounded-[12px] bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingCommunity ? 'animate-spin' : ''}`} />
                  重新整理
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  style={{
                    backgroundColor: activeSkinUi.accentPrimary,
                    color: activeSkinUi.accentOnPrimary,
                    borderRadius: activeSkinUi.radiusButton,
                  }}
                  className="native-tap h-10 px-4 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  製譜
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={communityQuery}
                  onChange={(e) => setCommunityQuery(e.target.value)}
                  placeholder="搜尋歌名或作者"
                  className="w-full h-9 pl-8 pr-8 rounded-[10px] bg-[#767680]/[0.22] border border-white/[0.06] text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:bg-[#767680]/[0.3]"
                />
                {communityQuery && (
                  <button
                    type="button"
                    onClick={() => setCommunityQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    aria-label="清除搜尋"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-white/[0.05] border border-white/10 rounded-[11px]">
                {(
                  [
                    ['all', '全部'],
                    ['sekai', 'SEKAI'],
                    ['osu', 'osu!'],
                    ['mine', '我的創作'],
                  ] as const
                ).map(([fId, fLabel]) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setCommunityFilter(fId)}
                    className={`h-8 px-2.5 rounded-[9px] text-xs font-semibold whitespace-nowrap transition-colors ${
                      communityFilter === fId
                        ? 'bg-white/[0.15] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {fLabel}
                  </button>
                ))}
              </div>
            </div>

            {communityError && (
              <div className="bg-rose-500/10 border border-rose-500/20 rounded-2xl p-4 text-xs text-rose-300">
                {communityError}
              </div>
            )}

            {loadingCommunity ? (
              <div
                style={{
                  backgroundColor: activeSkinUi.surfaceBg,
                  borderColor: activeSkinUi.borderColor,
                  borderRadius: activeSkinUi.radiusCard,
                }}
                className="border p-12 flex flex-col items-center justify-center gap-3 text-slate-400"
              >
                <Loader2
                  className="w-6 h-6 animate-spin"
                  style={{ color: activeSkinUi.accentPrimary }}
                />
                <span className="text-sm">正在載入社群譜面...</span>
              </div>
            ) : (() => {
              const q = communityQuery.trim().toLowerCase();
              const filteredCommunity = communityCharts.filter((c) => {
                if (communityFilter === 'sekai' && c.engine !== 'sekai') return false;
                if (communityFilter === 'osu' && c.engine !== 'osu') return false;
                if (communityFilter === 'mine' && (!user || c.authorId !== user.uid)) return false;
                if (q) {
                  return (
                    c.title.toLowerCase().includes(q) ||
                    c.artist.toLowerCase().includes(q) ||
                    c.authorName.toLowerCase().includes(q) ||
                    c.difficultyLabel.toLowerCase().includes(q)
                  );
                }
                return true;
              });

              if (filteredCommunity.length === 0) {
                return (
                  <div
                    style={{
                      backgroundColor: activeSkinUi.surfaceBg,
                      borderColor: activeSkinUi.borderColor,
                      borderRadius: activeSkinUi.radiusCard,
                    }}
                    className="border p-12 text-center space-y-3"
                  >
                    <Globe2 className="w-8 h-8 mx-auto" style={{ color: activeSkinUi.accentPrimary }} />
                    <div className="text-sm font-semibold text-white">
                      {communityCharts.length === 0
                        ? '目前還沒有社群上傳譜面'
                        : communityFilter === 'mine' && !user
                          ? '請先登入 Google 帳號以查看您上傳的譜面'
                          : '找不到符合條件的社群譜面'}
                    </div>
                    <p className="text-xs text-slate-400">
                      到「SEKAI」或「osu!」曲庫選一首喜歡的歌，點選「製譜」就能成為創作者！
                    </p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredCommunity.map((c) => {
                    const isLiked = likedIds.has(c.chartId);
                    const isOwn = user?.uid === c.authorId;
                    return (
                      <div
                        key={c.chartId}
                        style={{
                          backgroundColor: activeSkinUi.surfaceBg,
                          borderColor: activeSkinUi.borderColor,
                          borderRadius: activeSkinUi.radiusCard,
                        }}
                        className="backdrop-blur-xl border p-3.5 flex flex-col gap-3"
                      >
                        <div className="flex items-center gap-3.5">
                          <CoverImage
                            src={c.coverUrl}
                            alt={c.title}
                            proxy={c.engine === 'sekai'}
                            className="w-15 h-15 rounded-[14px] object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display font-bold text-sm text-white truncate">
                              {c.title}
                            </h3>
                            <p className="text-xs text-slate-400 truncate mt-0.5">{c.artist}</p>
                            <div className="text-xs text-teal-300 font-mono-num mt-1 truncate">
                              {c.engine === 'sekai' ? 'SEKAI' : 'osu!'} · {c.difficultyLabel} Lv.
                              {c.rating} · {c.notes.length} 鍵
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              作者 {c.authorName} · {c.playsCount} 次遊玩
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            disabled={launching}
                            onClick={() => void playCommunityChart(c)}
                            className={`native-tap flex-1 h-10 rounded-[12px] font-bold text-xs flex items-center justify-center gap-1.5 ${
                              c.engine === 'sekai'
                                ? 'bg-teal-400 hover:bg-teal-300 text-slate-950'
                                : 'bg-pink-500 hover:bg-pink-400 text-white'
                            }`}
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            開始遊玩
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleLike(c)}
                            className={`native-tap min-h-[40px] px-3 rounded-[12px] border text-xs font-mono-num flex items-center gap-1.5 ${
                              isLiked
                                ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                                : 'bg-white/[0.05] border-white/[0.08] text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                            {c.likesCount}
                          </button>
                          {isOwn && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteOwnChart(c.chartId)}
                              className="native-tap min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[12px] bg-white/[0.05] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                              aria-label="刪除譜面"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </section>
        )}

        {/* === HISTORY TAB === */}
        {activeTab === 'history' && (
          <section className="flex-1 min-h-0 overflow-y-auto overscroll-contain max-w-3xl w-full mx-auto space-y-4 pr-0.5 pb-4">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                遊玩成績紀錄
              </h1>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    localStorage.removeItem(RESULTS_STORAGE_KEY);
                  }}
                  className="text-xs text-slate-400 hover:text-rose-400 transition-colors"
                >
                  清除紀錄
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <div
                style={{
                  backgroundColor: activeSkinUi.surfaceBg,
                  borderColor: activeSkinUi.borderColor,
                  borderRadius: activeSkinUi.radiusCard,
                }}
                className="border p-10 text-center text-slate-400"
              >
                <Trophy className="w-8 h-8 mx-auto mb-3 text-slate-500" />
                <p className="text-sm">尚未有遊玩紀錄，挑選一首曲目開始吧</p>
              </div>
            ) : (
              <div
                style={{
                  backgroundColor: activeSkinUi.surfaceBg,
                  borderColor: activeSkinUi.borderColor,
                  borderRadius: activeSkinUi.radiusCard,
                }}
                className="divide-y divide-white/[0.06] backdrop-blur-xl border overflow-hidden"
              >
                {history.map((item) => (
                  <div key={item.id} className="p-3.5 sm:p-4 flex items-center gap-3.5">
                    <CoverImage
                      src={item.coverUrl}
                      alt={item.title}
                      proxy={item.engine === 'sekai'}
                      className="w-12 h-12 rounded-[12px] object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-display font-bold text-sm text-white truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {item.engine === 'taiko'
                          ? '太鼓達人'
                          : item.engine === 'sekai'
                            ? 'SEKAI'
                            : 'osu!'}{' '}
                        · {item.difficulty} · {new Date(item.playedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-sm font-bold text-white">
                        {item.score.toLocaleString()}
                      </div>
                      <div className="font-mono-num text-xs text-slate-400">
                        {item.grade} · {item.accuracy.toFixed(1)}% · {item.maxCombo}x
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* === SKINS, HIT EFFECTS & SETTINGS TAB === */}
        {activeTab === 'settings' && (
          <section className="flex-1 min-h-0 overflow-y-auto overscroll-contain max-w-3xl w-full mx-auto space-y-5 pr-0.5 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                皮膚商店、工坊與設定
              </h1>
              <div className="flex items-center gap-2">
                <div className="h-10 px-3.5 rounded-[12px] bg-amber-500/15 border border-amber-400/25 flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  <span className="font-mono-num text-sm font-bold text-amber-300">
                    {wallet.coins} 金幣
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSkin(null);
                    setWorkshopOpen(true);
                  }}
                  style={{
                    backgroundColor: activeSkinUi.accentPrimary,
                    color: activeSkinUi.accentOnPrimary,
                    borderRadius: activeSkinUi.radiusButton,
                  }}
                  className="native-tap h-10 px-4 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Palette className="w-4 h-4" />
                  開啟皮膚工坊
                </button>
              </div>
            </div>

            {skinShopNotice && (
              <div
                className={`rounded-[14px] px-4 py-2.5 text-xs flex items-center justify-between ${
                  skinShopNotice.type === 'ok'
                    ? 'bg-teal-500/15 border border-teal-400/30 text-teal-200'
                    : 'bg-rose-500/15 border border-rose-400/30 text-rose-200'
                }`}
              >
                <span>{skinShopNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setSkinShopNotice(null)}
                  className="text-current opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Active Skin & Quick Switcher Strip */}
            <div
              style={{
                background: activeSkinUi.bgGradient,
                borderColor: activeSkinUi.accentPrimary,
                borderRadius: activeSkinUi.radiusCard,
              }}
              className="border p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-slate-400">
                    <span>目前套用中</span>
                    <span className="px-1.5 py-0.5 rounded-[5px] bg-white/[0.09] text-slate-200 font-medium tracking-normal">
                      {getSkinTargetGameLabel(activeSkinConfig.targetGame)}
                    </span>
                  </div>
                  <div className="font-display text-lg font-black text-white truncate">
                    {activeSkinConfig.name}
                  </div>
                  <p className="text-xs text-slate-300/80 line-clamp-1">
                    {activeSkinConfig.description}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openWorkshopFromTemplate(activeSkinConfig)}
                    className="native-tap h-9 px-3 rounded-[10px] bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    複製微調
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkinPickerOpen(true)}
                    style={{
                      backgroundColor: activeSkinUi.accentPrimary,
                      color: activeSkinUi.accentOnPrimary,
                    }}
                    className="native-tap h-9 px-3 rounded-[10px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    快速總覽
                  </button>
                </div>
              </div>

              {/* One-tap horizontal rail of owned & favorited skins */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#8E8E93]">
                  <span>已擁有 · {ownedSkinsList.length}</span>
                  <span>左滑切換</span>
                </div>
                <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
                  {[...ownedSkinsList]
                    .sort((a, b) => {
                      const aFav = favoriteSkinIds.includes(a.id) ? 1 : 0;
                      const bFav = favoriteSkinIds.includes(b.id) ? 1 : 0;
                      return bFav - aFav;
                    })
                    .map((sk) => {
                      const isSel = mods.skinId === sk.id;
                      const isFav = favoriteSkinIds.includes(sk.id);
                      const skUi = getSkinUiTheme(sk);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => handleBuyOrEquipSkin(sk, false)}
                          style={{
                            backgroundColor: isSel ? `${skUi.accentPrimary}28` : 'rgba(0,0,0,0.35)',
                            borderColor: isSel ? skUi.accentPrimary : 'rgba(255,255,255,0.1)',
                          }}
                          className="native-tap shrink-0 px-3 py-2 rounded-[12px] border flex items-center gap-2 text-left transition-colors"
                        >
                          <div className="flex items-center gap-0.5 shrink-0">
                            <span
                              className="w-2.5 h-4 rounded-[3px]"
                              style={{ backgroundColor: sk.sekai.tapFill }}
                            />
                            <span
                              className="w-2.5 h-4 rounded-[3px]"
                              style={{ backgroundColor: sk.sekai.critFill }}
                            />
                            <span
                              className="w-2.5 h-4 rounded-[3px]"
                              style={{ backgroundColor: sk.sekai.flickFill }}
                            />
                          </div>
                          <span className="text-xs font-bold text-white whitespace-nowrap">
                            {sk.name}
                          </span>
                          {isFav && (
                            <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Theme Skin Shop & Multi-Skin Manager */}
            <div
              style={{
                backgroundColor: activeSkinUi.surfaceBg,
                borderColor: activeSkinUi.borderColor,
                borderRadius: activeSkinUi.radiusCard,
              }}
              className="backdrop-blur-xl border p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-white/80" />
                    外觀商店 · {manageableSkins.length}
                  </div>
                </div>
                <div className="ios-segmented flex items-center">
                  {(
                    [
                      ['all', '全部'],
                      ['owned', '已擁有'],
                      ['favorites', `最愛 ${favoriteSkinIds.length}`],
                      ['community', '市集'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSkinFilter(id)}
                      className={`ios-segment-btn px-2.5 h-[30px] text-[12px] whitespace-nowrap ${
                        skinFilter === id ? 'ios-segment-btn-active' : ''
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Game Category Segmented Row */}
              <div className="ios-segmented flex items-center w-full">
                {SKIN_TARGET_GAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSkinGameFilter(opt.id)}
                    className={`ios-segment-btn flex-1 h-[32px] text-[12px] whitespace-nowrap ${
                      skinGameFilter === opt.id ? 'ios-segment-btn-active' : ''
                    }`}
                  >
                    {opt.id === 'all' ? '全遊戲' : opt.label}
                  </button>
                ))}
              </div>

              {/* Search Bar for Skin Manager */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={skinManagerQuery}
                  onChange={(e) => setSkinManagerQuery(e.target.value)}
                  placeholder="搜尋外觀"
                  className="w-full h-9 pl-8 pr-8 rounded-[10px] bg-[#767680]/[0.22] border border-white/[0.06] text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:bg-[#767680]/[0.3]"
                />
                {skinManagerQuery && (
                  <button
                    type="button"
                    onClick={() => setSkinManagerQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    aria-label="清除搜尋"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Built-in Theme Skins */}
              {skinFilter !== 'community' && (() => {
                const q = skinManagerQuery.trim().toLowerCase();
                const filteredOfficial = NOTE_SKINS.filter((sk) => {
                  if (skinFilter === 'owned' && !isSkinOwned(sk)) return false;
                  if (skinFilter === 'favorites' && !favoriteSkinIds.includes(sk.id)) return false;
                  if (!matchesSkinGameFilter(sk, skinGameFilter)) return false;
                  if (q) {
                    return (
                      sk.name.toLowerCase().includes(q) ||
                      sk.description.toLowerCase().includes(q) ||
                      sk.themeStyle.toLowerCase().includes(q) ||
                      getSkinTargetGameLabel(sk.targetGame).toLowerCase().includes(q)
                    );
                  }
                  return true;
                });
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                      <span>精選主題 · {filteredOfficial.length} / {NOTE_SKINS.length}</span>
                      <span className="text-[11px] font-normal text-[#8E8E93]">全數含太鼓專屬舞台</span>
                    </div>
                    {filteredOfficial.length === 0 ? (
                      <div className="rounded-[14px] bg-white/[0.02] border border-dashed border-white/10 py-5 text-center text-xs text-slate-400">
                        此分類暫無符合條件的官方皮膚
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {filteredOfficial.map((sk) => {
                          const owned = isSkinOwned(sk);
                          const selected = mods.skinId === sk.id;
                          const isFav = favoriteSkinIds.includes(sk.id);
                          const skUi = getSkinUiTheme(sk);
                          const skTaiko = getTaikoSkinTheme(sk);
                          return (
                            <div
                              key={sk.id}
                              style={{
                                background: skUi.bgGradient,
                                borderColor: selected ? skUi.accentPrimary : skUi.borderColor,
                              }}
                              className={`p-3.5 rounded-[16px] border transition-colors flex flex-col justify-between gap-3 ${
                                selected ? 'ring-1 ring-white/40 text-white shadow-lg' : 'text-slate-200'
                              }`}
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 space-y-1">
                                    <span className="text-sm font-bold flex items-center gap-1.5 min-w-0">
                                      {sk.themeStyle === 'matsuri' && (
                                        <Drum className="w-3.5 h-3.5 text-orange-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'christmas' && (
                                        <Snowflake className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'sakura' && (
                                        <Sparkles className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'cyber' && (
                                        <Zap className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'ocean' && (
                                        <Waves className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'pixel' && (
                                        <Gamepad2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'matcha' && (
                                        <Leaf className="w-3.5 h-3.5 text-lime-300 shrink-0" />
                                      )}
                                      {sk.themeStyle === 'gothic' && (
                                        <Moon className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                                      )}
                                      <span className="truncate">{sk.name}</span>
                                    </span>
                                    <div className="flex items-center gap-1.5 text-[10px] text-slate-300/90">
                                      <span className="px-1.5 py-0.5 rounded-[5px] bg-black/40 border border-white/10 font-medium">
                                        {getSkinTargetGameLabel(sk.targetGame)}
                                      </span>
                                      <span className="text-slate-400 truncate">
                                        太鼓舞台 · {skTaiko.plaqueTitle || '專屬紋飾'}
                                      </span>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => toggleFavoriteSkin(sk.id)}
                                    className="native-tap w-8 h-8 rounded-[8px] bg-black/35 hover:bg-black/55 flex items-center justify-center shrink-0"
                                    title={isFav ? '取消最愛' : '加入最愛'}
                                    aria-label={isFav ? '取消最愛' : '加入最愛'}
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${
                                        isFav ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                                      }`}
                                    />
                                  </button>
                                </div>

                                {/* SEKAI 4-Note + Taiko Don/Kat Preview Strip */}
                                <div className="flex items-center gap-2 bg-black/45 border border-white/10 rounded-[10px] p-1.5">
                                  <div className="flex-1 grid grid-cols-4 gap-1.5">
                                    {(
                                      [
                                        ['TAP', sk.sekai.tapFill],
                                        ['CRIT', sk.sekai.critFill],
                                        ['FLICK', sk.sekai.flickFill],
                                        ['SLIDE', sk.sekai.slideFill],
                                      ] as const
                                    ).map(([lbl, fill]) => (
                                      <div key={lbl} className="flex flex-col items-center gap-0.5">
                                        <span
                                          className="h-2.5 w-full border border-white/75"
                                          style={{
                                            backgroundColor: fill,
                                            borderRadius:
                                              sk.themeStyle === 'pixel'
                                                ? '2px'
                                                : sk.themeStyle === 'ocean'
                                                  ? '999px'
                                                  : sk.themeStyle === 'cyber' ||
                                                      sk.themeStyle === 'gothic'
                                                    ? '3px'
                                                    : '5px',
                                          }}
                                        />
                                        <span className="text-[9px] font-mono-num text-slate-400 leading-none">
                                          {lbl}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                  <div
                                    className="flex flex-col items-center gap-0.5 pl-2 border-l border-white/10 shrink-0"
                                    title="太鼓 咚 / 咔"
                                  >
                                    <div className="flex items-center gap-1">
                                      <span
                                        className="w-3 h-3 rounded-full border border-white/80"
                                        style={{ backgroundColor: skTaiko.donColor }}
                                      />
                                      <span
                                        className="w-3 h-3 rounded-full border border-white/80"
                                        style={{ backgroundColor: skTaiko.katColor }}
                                      />
                                    </div>
                                    <span className="text-[9px] font-mono-num text-slate-400 leading-none">
                                      太鼓
                                    </span>
                                  </div>
                                </div>

                                <div className="text-xs text-slate-300/80 leading-relaxed line-clamp-2">
                                  {sk.description}
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                                <span className="text-xs font-mono-num text-amber-300">
                                  {sk.price === 0
                                    ? '免費'
                                    : owned
                                      ? '已擁有'
                                      : `${sk.price} 金幣`}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openWorkshopFromTemplate(sk)}
                                    className="native-tap h-9 w-9 rounded-[10px] bg-black/35 hover:bg-black/55 border border-white/10 flex items-center justify-center text-slate-300"
                                    title="以此造型為底稿在工坊自製"
                                    aria-label="複製微調"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleBuyOrEquipSkin(sk, false)}
                                    style={
                                      selected
                                        ? {
                                            backgroundColor: skUi.accentPrimary,
                                            color: skUi.accentOnPrimary,
                                          }
                                        : undefined
                                    }
                                    className={`native-tap h-9 px-3 rounded-[10px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap ${
                                      selected
                                        ? ''
                                        : owned
                                          ? 'bg-white/15 hover:bg-white/25 text-white'
                                          : wallet.coins >= sk.price
                                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                            : 'bg-white/5 text-slate-400'
                                    }`}
                                  >
                                    {selected ? (
                                      <>
                                        <Check className="w-3.5 h-3.5" />
                                        使用中
                                      </>
                                    ) : owned ? (
                                      '套用'
                                    ) : (
                                      <>
                                        <Lock className="w-3.5 h-3.5" />
                                        解鎖
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Player Created & Community Skin Shop */}
              <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-300">
                      玩家創作市集
                    </div>
                    <div className="text-[11px] text-[#8E8E93]">
                      無需登入即可直接上傳自製皮膚
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadCommunitySkins()}
                    className="native-tap h-8 px-2.5 rounded-[10px] bg-white/[0.06] hover:bg-white/10 text-[11px] text-slate-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${loadingCommunitySkins ? 'animate-spin' : ''}`}
                    />
                    重整
                  </button>
                </div>

                {(() => {
                  const merged = new Map<string, { skin: CustomSkinDoc; isCommunity: boolean }>();
                  for (const s of localCustomSkins) {
                    merged.set(s.id, { skin: s, isCommunity: false });
                  }
                  for (const s of communitySkins) {
                    merged.set(s.id, { skin: s, isCommunity: true });
                  }
                  const q = skinManagerQuery.trim().toLowerCase();
                  const list = Array.from(merged.values()).filter(({ skin, isCommunity }) => {
                    if (skinFilter === 'owned' && !isSkinOwned(skin)) return false;
                    if (skinFilter === 'favorites' && !favoriteSkinIds.includes(skin.id)) return false;
                    if (skinFilter === 'community' && !isCommunity) return false;
                    if (!matchesSkinGameFilter(skin, skinGameFilter)) return false;
                    if (q) {
                      return (
                        skin.name.toLowerCase().includes(q) ||
                        (skin.description || '').toLowerCase().includes(q) ||
                        (skin.authorName || '').toLowerCase().includes(q) ||
                        getSkinTargetGameLabel(skin.targetGame).toLowerCase().includes(q)
                      );
                    }
                    return true;
                  });

                  if (list.length === 0) {
                    return (
                      <div className="rounded-[16px] bg-white/[0.02] border border-dashed border-white/10 p-6 text-center space-y-2.5">
                        <div className="text-xs text-slate-400">
                          此遊戲分類尚未有玩家上架的皮膚
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSkin(null);
                            setWorkshopOpen(true);
                          }}
                          className="native-tap h-9 px-3.5 rounded-[10px] bg-white/12 border border-white/15 text-white text-xs font-semibold hover:bg-white/20"
                        >
                          開啟皮膚工坊（免登入上傳）
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {list.map(({ skin, isCommunity }) => {
                        const owned = isSkinOwned(skin);
                        const selected = mods.skinId === skin.id;
                        const isFav = favoriteSkinIds.includes(skin.id);
                        const isAuthor =
                          !isCommunity || (user && skin.authorId === user.uid);
                        const customTaiko = getTaikoSkinTheme(skin);
                        const hasAnyBg =
                          (skin.bgMode === 'custom' && Boolean(skin.assets.background)) ||
                          Boolean(skin.assets.taikoBg);
                        return (
                          <div
                            key={skin.id}
                            className={`p-3.5 rounded-[16px] border transition-colors flex flex-col justify-between gap-2.5 ${
                              selected
                                ? 'bg-teal-500/15 border-teal-400/70 text-white'
                                : 'bg-white/[0.03] border-white/[0.07] text-slate-300'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-sm font-bold truncate">{skin.name}</span>
                                    <span className="px-1.5 py-0.5 rounded-[5px] bg-white/[0.08] text-[10px] text-slate-200 font-medium shrink-0">
                                      {getSkinTargetGameLabel(skin.targetGame)}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {skin.authorName || '匿名創作者'}
                                    {isCommunity && typeof skin.purchasesCount === 'number'
                                      ? ` · ${skin.purchasesCount} 人擁有`
                                      : ''}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-xs font-mono-num font-bold text-amber-300">
                                    {skin.price === 0 ? '免費' : `${skin.price}`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleFavoriteSkin(skin.id)}
                                    className="native-tap w-8 h-8 rounded-[8px] bg-black/35 hover:bg-black/55 flex items-center justify-center"
                                    title={isFav ? '取消最愛' : '加入最愛'}
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${
                                        isFav ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* Miniature custom asset strip across games */}
                              <div className="flex items-center gap-1.5 bg-[#07080C]/70 rounded-[10px] p-1.5 border border-white/[0.05] overflow-hidden">
                                {skin.targetGame === 'osu' ? (
                                  <>
                                    {skin.assets.osuCircle ? (
                                      <img
                                        src={skin.assets.osuCircle}
                                        alt="osu circle"
                                        className="h-6 w-6 object-contain rounded-full"
                                      />
                                    ) : (
                                      skin.osu.comboColors.slice(0, 4).map((c, idx) => (
                                        <span
                                          key={idx}
                                          className="w-5 h-5 rounded-full border-2 border-white/80"
                                          style={{ backgroundColor: c }}
                                        />
                                      ))
                                    )}
                                    {skin.assets.osuCursor && (
                                      <img
                                        src={skin.assets.osuCursor}
                                        alt="osu cursor"
                                        className="h-5 w-5 object-contain"
                                      />
                                    )}
                                  </>
                                ) : skin.targetGame === 'taiko' ? (
                                  <>
                                    {skin.assets.don ? (
                                      <img src={skin.assets.don} alt="don" className="h-6 w-6 object-contain" />
                                    ) : (
                                      <span
                                        className="w-5 h-5 rounded-full border-2 border-white/80"
                                        style={{ backgroundColor: customTaiko.donColor }}
                                      />
                                    )}
                                    {skin.assets.kat ? (
                                      <img src={skin.assets.kat} alt="kat" className="h-6 w-6 object-contain" />
                                    ) : (
                                      <span
                                        className="w-5 h-5 rounded-full border-2 border-white/80"
                                        style={{ backgroundColor: customTaiko.katColor }}
                                      />
                                    )}
                                    {skin.assets.taikoBg && (
                                      <img
                                        src={skin.assets.taikoBg}
                                        alt="taiko bg"
                                        className="h-5 w-10 object-cover rounded-[4px] border border-white/15 ml-0.5"
                                      />
                                    )}
                                  </>
                                ) : (
                                  <>
                                    {(['tap', 'critical', 'flick', 'slide'] as const).map((partKey) => {
                                      const src = skin.assets[partKey];
                                      return src ? (
                                        <img
                                          key={partKey}
                                          src={src}
                                          alt={partKey}
                                          className="h-5 w-9 object-contain"
                                        />
                                      ) : (
                                        <span
                                          key={partKey}
                                          className="h-2.5 w-7 rounded-sm opacity-85"
                                          style={{
                                            backgroundColor:
                                              partKey === 'tap'
                                                ? skin.sekai.tapFill
                                                : partKey === 'critical'
                                                  ? skin.sekai.critFill
                                                  : partKey === 'flick'
                                                    ? skin.sekai.flickFill
                                                    : skin.sekai.slideFill,
                                          }}
                                        />
                                      );
                                    })}
                                    <span className="flex items-center gap-0.5 pl-1.5 ml-0.5 border-l border-white/10">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-white/75"
                                        style={{ backgroundColor: customTaiko.donColor }}
                                      />
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-white/75"
                                        style={{ backgroundColor: customTaiko.katColor }}
                                      />
                                    </span>
                                  </>
                                )}
                                {hasAnyBg && (
                                  <span className="ml-auto text-[10px] text-pink-300 flex items-center gap-0.5 shrink-0">
                                    <ImageIcon className="w-3 h-3" />
                                    背景
                                  </span>
                                )}
                              </div>

                              {skin.description && (
                                <div className="text-xs text-slate-400 line-clamp-2">
                                  {skin.description}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                              <button
                                type="button"
                                onClick={() => handleBuyOrEquipSkin(skin, isCommunity)}
                                className={`native-tap flex-1 h-9 px-3 rounded-[10px] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                  selected
                                    ? 'bg-teal-400 text-slate-950'
                                    : owned
                                      ? 'bg-white/10 hover:bg-white/20 text-white'
                                      : wallet.coins >= skin.price
                                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                        : 'bg-white/5 text-slate-400'
                                }`}
                              >
                                {selected ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    使用中
                                  </>
                                ) : owned ? (
                                  '套用'
                                ) : (
                                  <>
                                    <Lock className="w-3.5 h-3.5" />
                                    購買 ({skin.price})
                                  </>
                                )}
                              </button>
                              {isAuthor && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSkin(skin);
                                      setWorkshopOpen(true);
                                    }}
                                    className="native-tap h-9 w-9 rounded-[10px] bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-slate-300"
                                    title="編輯自製皮膚"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteSkin(skin, isCommunity)}
                                    className="native-tap h-9 w-9 rounded-[10px] bg-white/[0.06] hover:bg-rose-500/20 flex items-center justify-center text-slate-400 hover:text-rose-300"
                                    title="刪除皮膚"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Hit Effects */}
            <div
              style={{
                backgroundColor: activeSkinUi.surfaceBg,
                borderColor: activeSkinUi.borderColor,
                borderRadius: activeSkinUi.radiusCard,
              }}
              className="backdrop-blur-xl border p-4 sm:p-5 space-y-3"
            >
              <div className="text-sm font-bold text-white">打擊粒子特效 (Hit Effect)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {HIT_EFFECTS.map((ef) => {
                  const selected = mods.hitEffectId === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => setMods((m) => ({ ...m, hitEffectId: ef.id }))}
                      style={
                        selected
                          ? {
                              backgroundColor: `${activeSkinUi.accentSecondary}24`,
                              borderColor: activeSkinUi.accentSecondary,
                            }
                          : undefined
                      }
                      className={`native-tap text-left p-3.5 rounded-[14px] border ${
                        selected
                          ? 'text-white'
                          : 'bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-sm font-bold">{ef.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{ef.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sound Packs */}
            <div
              style={{
                backgroundColor: activeSkinUi.surfaceBg,
                borderColor: activeSkinUi.borderColor,
                borderRadius: activeSkinUi.radiusCard,
              }}
              className="backdrop-blur-xl border p-4 sm:p-5 space-y-3"
            >
              <div className="text-sm font-bold text-white">打擊音效組 (Hitsound Pack)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SOUND_PACKS.map((sp) => {
                  const selected = mods.soundPack === sp.id;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        rhythmAudio.soundPack = sp.id;
                        rhythmAudio.playSekaiTap(false);
                        setMods((m) => ({ ...m, soundPack: sp.id }));
                      }}
                      className={`native-tap text-left p-3 rounded-[14px] border ${
                        selected
                          ? 'bg-white/15 border-white/40 text-white'
                          : 'bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-sm font-bold">{sp.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{sp.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gameplay Toggles & Sliders */}
            <div
              style={{
                backgroundColor: activeSkinUi.surfaceBg,
                borderColor: activeSkinUi.borderColor,
                borderRadius: activeSkinUi.radiusCard,
              }}
              className="backdrop-blur-xl border p-4 sm:p-5 space-y-4"
            >
              <SettingToggle
                label="自動演示"
                desc="自動擊打所有音符"
                checked={mods.autoPlay}
                onChange={(v) => setMods((m) => ({ ...m, autoPlay: v }))}
              />
              <SettingToggle
                label="不死模式"
                desc="血量歸零不中斷"
                checked={mods.noFail}
                onChange={(v) => setMods((m) => ({ ...m, noFail: v }))}
              />
              <SettingToggle
                label="鏡像譜面"
                desc="SEKAI 軌道左右反轉"
                checked={mods.mirror}
                onChange={(v) => setMods((m) => ({ ...m, mirror: v }))}
              />
              <SettingToggle
                label="太鼓震動"
                desc="12ms 觸控回饋"
                checked={mods.hapticsEnabled !== false}
                onChange={(v) => setMods((m) => ({ ...m, hapticsEnabled: v }))}
              />

              <div className="pt-2 border-t border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-200 font-medium">歌曲速度倍率</span>
                  <span className="font-mono-num text-slate-400">{mods.speedMultiplier}x</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[0.75, 1, 1.25, 1.5].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setMods((m) => ({ ...m, speedMultiplier: spd }))}
                      style={
                        mods.speedMultiplier === spd
                          ? {
                              backgroundColor: activeSkinUi.accentPrimary,
                              color: activeSkinUi.accentOnPrimary,
                            }
                          : undefined
                      }
                      className={`native-tap h-11 rounded-[12px] text-xs font-mono-num font-bold ${
                        mods.speedMultiplier === spd
                          ? ''
                          : 'bg-white/[0.06] text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white font-medium">下落流速</span>
                  <span className="font-mono-num text-[#8E8E93]">
                    {mods.sekaiNoteSpeed.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={12}
                  step={0.5}
                  value={mods.sekaiNoteSpeed}
                  onChange={(e) =>
                    setMods((m) => ({ ...m, sekaiNoteSpeed: Number(e.target.value) }))
                  }
                  className="w-full accent-white"
                />
              </div>

              <div className="pt-2 border-t border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white font-medium">音訊延遲</span>
                  <span className="font-mono-num text-[#8E8E93]">
                    {mods.audioOffsetMs > 0 ? `+${mods.audioOffsetMs}` : mods.audioOffsetMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={-200}
                  max={200}
                  step={5}
                  value={mods.audioOffsetMs}
                  onChange={(e) =>
                    setMods((m) => ({ ...m, audioOffsetMs: Number(e.target.value) }))
                  }
                  className="w-full accent-white"
                />
                <button
                  type="button"
                  onClick={() => setShowGlobalCalibrator(true)}
                  className="native-tap w-full h-10 rounded-[12px] bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.09] text-xs font-semibold text-white transition-colors"
                >
                  節拍器校準
                </button>
              </div>

              <div className="pt-2 border-t border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white font-medium">背景暗化</span>
                  <span className="font-mono-num text-[#8E8E93]">
                    {Math.round(mods.bgDim * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={0.95}
                  step={0.05}
                  value={mods.bgDim}
                  onChange={(e) => setMods((m) => ({ ...m, bgDim: Number(e.target.value) }))}
                  className="w-full accent-white"
                />
              </div>

              <div className="pt-3 border-t border-white/[0.07] space-y-2">
                <div className="text-sm font-medium text-white">代理伺服器</div>
                <p className="text-xs text-[#8E8E93]">
                  預設 {DEFAULT_BACKEND_URL}
                </p>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={apiInputDraft}
                    onChange={(e) => setApiInputDraft(e.target.value)}
                    placeholder={DEFAULT_BACKEND_URL}
                    className="flex-1 h-10 px-3 rounded-[12px] bg-[#07080C] border border-white/10 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-teal-400/50"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cleaned = apiInputDraft.trim().replace(/\/+$/, '');
                      try {
                        if (cleaned) localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
                        else localStorage.removeItem(API_BASE_STORAGE_KEY);
                      } catch {
                        // ignore
                      }
                      setCustomApiBase(cleaned);
                      setIsStaticHost(IS_KNOWN_STATIC_HOST && !cleaned && !ENV_API_BASE);
                      showAppToast('ok', cleaned ? `已儲存代理後端：${cleaned}` : '已儲存代理後端設定');
                    }}
                    className="native-tap h-10 px-4 rounded-[12px] bg-white/10 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    儲存
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.removeItem(API_BASE_STORAGE_KEY);
                      } catch {
                        // ignore
                      }
                      setApiInputDraft(ENV_API_BASE || DEFAULT_BACKEND_URL);
                      setCustomApiBase('');
                      setIsStaticHost(IS_KNOWN_STATIC_HOST && !ENV_API_BASE);
                      showAppToast('info', '已重設為預設代理後端網址');
                    }}
                    className="native-tap h-10 px-3 rounded-[12px] bg-white/[0.06] hover:bg-white/15 text-xs font-medium text-slate-300 whitespace-nowrap"
                  >
                    重設
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* === INTERNET LIBRARY TAB === */}
        {activeTab === 'library' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 wide:grid-cols-[minmax(300px,47%)_1fr] lg:grid-cols-[460px_1fr] gap-2 sm:gap-4 lg:gap-6">
            {/* Left / Portrait Main Column: Native Controls + Edge-to-Edge CD Arc + Bottom Deck */}
            <section className="flex flex-col min-h-0 gap-2 compact-landscape:gap-1.5">
              {/* Mobile Native iOS Segmented Engine Switcher */}
              <div className="ios-segmented wide:hidden shrink-0">
                <button
                  type="button"
                  onClick={() => setEngine('sekai')}
                  className={`ios-segment-btn ${engine === 'sekai' ? 'ios-segment-btn-active' : ''}`}
                >
                  SEKAI
                </button>
                <button
                  type="button"
                  onClick={() => setEngine('osu')}
                  className={`ios-segment-btn ${engine === 'osu' ? 'ios-segment-btn-active' : ''}`}
                >
                  osu!
                </button>
                <button
                  type="button"
                  onClick={() => setEngine('taiko')}
                  className={`ios-segment-btn ${engine === 'taiko' ? 'ios-segment-btn-active' : ''}`}
                >
                  太鼓
                </button>
              </div>

              {/* Native Frosted Smart Search + Compact Focus Popover (0px layout impact when closed) */}
              <form onSubmit={handleSearchSubmit} className="relative z-40 shrink-0">
                <div className="relative flex items-center">
                  {loadingList && query.trim() ? (
                    <Loader2
                      className="w-4 h-4 animate-spin absolute left-3.5 pointer-events-none"
                      style={{ color: activeSkinUi.accentPrimary }}
                    />
                  ) : (
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                  )}
                  <input
                    type="search"
                    enterKeyHint="search"
                    value={query}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => {
                      window.setTimeout(() => setSearchFocused(false), 160);
                    }}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜尋歌曲或歌手"
                    className="w-full h-9 pl-9 pr-14 rounded-[10px] bg-[#767680]/[0.22] text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:bg-[#767680]/[0.32] transition-colors"
                  />
                  {query && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => runImmediateSearch('')}
                      aria-label="清除搜尋"
                      className="absolute right-10 w-6 h-6 flex items-center justify-center rounded-full bg-white/15 text-[#E5E5EA] hover:bg-white/25 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="submit"
                    aria-label="搜尋"
                    className="native-tap absolute right-1.5 h-7 px-2.5 rounded-[7px] bg-white/[0.14] hover:bg-white/[0.22] text-[12px] font-semibold text-white whitespace-nowrap"
                  >
                    搜尋
                  </button>
                </div>

                {searchFocused && (
                  <div
                    onMouseDown={(e) => e.preventDefault()}
                    style={{
                      backgroundColor: activeSkinUi.surfaceElevated,
                      borderColor: activeSkinUi.borderColor,
                      borderRadius: activeSkinUi.radiusCard,
                    }}
                    className="absolute left-0 right-0 top-full mt-1.5 z-50 border backdrop-blur-2xl shadow-2xl p-3 space-y-2.5"
                  >
                    {engine === 'sekai' && sonolusServer !== 'untitled' && (
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                        <span className="text-[11px] text-slate-400 flex items-center gap-1 shrink-0">
                          <ArrowUpDown className="w-3 h-3" />
                          排序
                        </span>
                        <div className="flex items-center gap-1">
                          {(
                            [
                              ['newest', '最新收錄'],
                              ['oldest', '最早收錄'],
                              ['level_desc', '難度高→低'],
                              ['level_asc', '難度低→高'],
                            ] as const
                          ).map(([modeKey, label]) => (
                            <button
                              key={modeKey}
                              type="button"
                              onClick={() => setSekaiSort(modeKey)}
                              style={
                                sekaiSort === modeKey
                                  ? {
                                      backgroundColor: activeSkinUi.accentPrimary,
                                      color: activeSkinUi.accentOnPrimary,
                                    }
                                  : undefined
                              }
                              className={`h-6 px-2 rounded-md text-[10px] font-bold transition-colors ${
                                sekaiSort === modeKey
                                  ? ''
                                  : 'bg-white/[0.06] text-slate-300 hover:bg-white/15'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {recentQueries.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          最近搜尋
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {recentQueries.map((rq) => (
                            <button
                              key={rq}
                              type="button"
                              onClick={() => runImmediateSearch(rq)}
                              className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/15 text-[11px] text-slate-100 transition-colors"
                            >
                              {rq}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400">
                        {engine === 'sekai'
                          ? '角色 / 熱門推薦搜尋'
                          : engine === 'taiko'
                            ? '太鼓達人熱門推薦'
                            : 'osu! 熱門推薦'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickSearchPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => runImmediateSearch(preset)}
                            style={{
                              borderColor: `${activeSkinUi.accentPrimary}44`,
                            }}
                            className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/15 border text-[11px] text-slate-200 transition-colors"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </form>

              {engine === 'osu' ? (
                <div className="ios-segmented shrink-0">
                  {(
                    [
                      ['all', '全部'],
                      ['ranked', '官方'],
                      ['loved', '精選'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOsuStatus(val)}
                      className={`ios-segment-btn ${
                        osuStatus === val ? 'ios-segment-btn-active' : ''
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : engine === 'taiko' ? (
                <div className="ios-segmented shrink-0">
                  {(
                    [
                      ['all', '全部'],
                      ['native', '原生'],
                      ['ranked', '官方'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTaikoFilter(val)}
                      className={`ios-segment-btn ${
                        taikoFilter === val ? 'ios-segment-btn-active' : ''
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="ios-segmented shrink-0">
                  {(
                    [
                      ['all', '全部'],
                      ['sekai', '官方'],
                      ['untitled', '自製'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSonolusServer(val)}
                      className={`ios-segment-btn ${
                        sonolusServer === val ? 'ios-segment-btn-active' : ''
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {engine === 'sekai' &&
                sonolusServer === 'untitled' &&
                isStaticHost &&
                !customApiBase &&
                !ENV_API_BASE && (
                  <div className="shrink-0 bg-amber-500/10 border border-amber-500/20 rounded-[12px] px-3 py-1.5 text-[11px] text-amber-200 leading-snug">
                    靜態網頁模式預設建議使用「Sekai.best 官方譜面」或「osu!」，或於設定填入代理網址解鎖 Untitled。
                  </div>
                )}

              {listError && (
                <div className="shrink-0 bg-rose-500/10 border border-rose-500/20 rounded-[12px] px-3 py-2 text-xs text-rose-300">
                  {listError}
                </div>
              )}

              {/* Fixed Large Rotating CD + Curved Parallel Song Cards (Infinite Scroll) */}
              <HalfCdCarousel
                items={cdItems}
                activeIndex={activeCdIndex}
                onSelectIndex={handleCdSelectIndex}
                accent={engine}
                skinUi={activeSkinUi}
                themeStyle={activeSkinConfig.themeStyle}
                loading={loadingList}
                loadingMore={loadingMore}
                hasMore={
                  engine === 'osu' || engine === 'taiko'
                    ? osuHasMore
                    : libraryPage + 1 < sonolusPageCount
                }
                onReachEnd={handleLoadMoreLibrary}
                emptyText={
                  engine === 'taiko'
                    ? '找不到符合條件的太鼓達人譜面'
                    : engine === 'osu'
                      ? '找不到符合條件的 osu! 譜面'
                      : '找不到符合條件的世界企劃譜面'
                }
                previewingUrl={previewingUrl}
                onTogglePreview={togglePreview}
              />

              {/* Portrait Unified Bottom Console Deck (Flush Native Glass) */}
              <div
                className="wide:hidden shrink-0 -mx-3 px-3 pt-2 pb-2 backdrop-blur-2xl border-t space-y-2 transition-colors duration-300"
                style={{
                  backgroundColor: activeSkinUi.surfaceElevated,
                  borderColor: activeSkinUi.borderColor,
                }}
              >
                {/* Post-selection Multi-Singer Switcher (pinned label + smooth horizontal swipe rail) */}
                {engine === 'sekai' && activeSonolusVocals.length > 1 && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 shrink-0">
                      <Mic2 className="w-3 h-3" style={{ color: activeSkinUi.accentPrimary }} />
                      歌手
                    </span>
                    <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pr-1">
                      {activeSonolusVocals.map((v, vIdx) => {
                        const isSel = vIdx === selectedVocalIdx;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setSelectedVocalIdx(vIdx);
                              if (previewingUrl) togglePreview(v.bgmUrl);
                            }}
                            style={
                              isSel
                                ? {
                                    backgroundColor: `${activeSkinUi.accentPrimary}28`,
                                    borderColor: activeSkinUi.accentPrimary,
                                    color: '#FFFFFF',
                                  }
                                : undefined
                            }
                            className={`native-tap h-7 px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                              isSel
                                ? ''
                                : 'bg-white/[0.045] border-white/[0.07] text-slate-400 hover:text-white'
                            }`}
                          >
                            {v.singers && v.singers !== v.caption ? v.singers : v.caption}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {engine === 'sekai' &&
                  selectedSonolusGroup?.server === 'untitled' &&
                  selectedSonolusGroup?.variants &&
                  selectedSonolusGroup.variants.length > 1 && (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 shrink-0">
                        <Mic2 className="w-3 h-3" style={{ color: activeSkinUi.accentPrimary }} />
                        版本
                      </span>
                      <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pr-1">
                        {selectedSonolusGroup.variants.map((vr, vIdx) => {
                          const isSel = vIdx === selectedSonolusVariantIdx;
                          return (
                            <button
                              key={vr.variantKey}
                              type="button"
                              onClick={() => handleSelectSonolusVariant(vIdx)}
                              style={
                                isSel
                                  ? {
                                      backgroundColor: `${activeSkinUi.accentPrimary}28`,
                                      borderColor: activeSkinUi.accentPrimary,
                                      color: '#FFFFFF',
                                    }
                                  : undefined
                              }
                              className={`native-tap h-7 px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 whitespace-nowrap max-w-[160px] truncate ${
                                isSel
                                  ? ''
                                  : 'bg-white/[0.045] border-white/[0.07] text-slate-400 hover:text-white'
                              }`}
                            >
                              {vr.singerLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {(engine === 'osu' || engine === 'taiko') &&
                  selectedOsuGroup &&
                  selectedOsuGroup.variants.length > 1 && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 shrink-0">
                      <Mic2 className="w-3 h-3" style={{ color: activeSkinUi.accentSecondary }} />
                      歌手
                    </span>
                    <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pr-1">
                      {selectedOsuGroup.variants.map((variant) => {
                        const isSel = selectedOsuSet?.id === variant.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => handleSelectOsuSet(variant, true)}
                            style={
                              isSel
                                ? {
                                    backgroundColor: `${activeSkinUi.accentSecondary}28`,
                                    borderColor: activeSkinUi.accentSecondary,
                                    color: '#FFFFFF',
                                  }
                                : undefined
                            }
                            className={`native-tap h-7 px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 whitespace-nowrap max-w-[160px] truncate ${
                              isSel
                                ? ''
                                : 'bg-white/[0.045] border-white/[0.07] text-slate-400 hover:text-white'
                            }`}
                          >
                            {variant.artist}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {engine === 'sekai' && selectedSonolusGroup ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {activeSonolusLevels.map((lvl, idx) => {
                        const isSel = idx === selectedSonolusDiffIdx;
                        const badgeCls =
                          SEKAI_DIFF_BADGE[lvl.difficultyTag.toUpperCase()] ||
                          'text-teal-300 border-teal-400/40 bg-teal-500/15';
                        const diffTier = getSonolusDiffTier(lvl, clearRecords, history);
                        return (
                          <button
                            key={lvl.name}
                            type="button"
                            onClick={() => setSelectedSonolusDiffIdx(idx)}
                            className={`native-tap h-8 px-2.5 rounded-[10px] border shrink-0 flex items-center gap-1.5 whitespace-nowrap ${
                              isSel
                                ? `${badgeCls} ring-1 ring-white/35`
                                : 'bg-white/[0.045] border-white/[0.07] text-slate-400 hover:text-white'
                            }`}
                          >
                            <DifficultyDiamonds tiers={[diffTier]} size="xs" />
                            <span className="text-[11px] font-bold">{lvl.difficultyTag}</span>
                            <span className="font-mono-num text-[11px] font-bold">
                              Lv.{lvl.rating}
                            </span>
                          </button>
                        );
                      })}
                      {selectedSonolusGroup.server === 'untitled' && (
                        <button
                          type="button"
                          disabled={generatingUntitledKey === selectedSonolusGroup.groupKey}
                          onClick={() => void generateUntitledDifficulties(selectedSonolusGroup)}
                          style={{
                            borderColor: `${activeSkinUi.accentPrimary}66`,
                            backgroundColor: `${activeSkinUi.accentPrimary}1A`,
                          }}
                          className="native-tap h-8 px-2.5 rounded-[10px] border shrink-0 flex items-center gap-1 text-[11px] font-bold text-teal-200 whitespace-nowrap"
                        >
                          {generatingUntitledKey === selectedSonolusGroup.groupKey ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Wand2 className="w-3 h-3" />
                          )}
                          AI 自動 4 難度
                        </button>
                      )}
                    </div>
                  </div>
                ) : (engine === 'osu' || engine === 'taiko') && selectedOsuSet ? (
                  unpackingSet ? (
                    <div className="h-8 flex items-center gap-2 px-1 text-xs text-slate-400">
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin shrink-0"
                        style={{ color: engine === 'taiko' ? '#F87171' : activeSkinUi.accentSecondary }}
                      />
                      <span>正在載入譜面難度...</span>
                    </div>
                  ) : unpackedDiffs.length > 0 ? (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {unpackedDiffs.map((d, idx) => {
                        const isSel = idx === selectedUnpackedIdx;
                        const diffTier =
                          engine === 'taiko'
                            ? getTaikoDiffTier(selectedOsuSet, d.version, clearRecords, history)
                            : getOsuDiffTier(selectedOsuSet, d.version, clearRecords, history);
                        return (
                          <button
                            key={d.filename}
                            type="button"
                            onClick={() => setSelectedUnpackedIdx(idx)}
                            className={`native-tap h-8 px-3 rounded-[10px] border shrink-0 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap max-w-[175px] ${
                              isSel
                                ? engine === 'taiko'
                                  ? 'bg-red-500/25 border-red-400/80 text-white'
                                  : 'bg-pink-500/20 border-pink-400/70 text-white'
                                : 'bg-white/[0.045] border-white/[0.07] text-slate-400 hover:text-white'
                            }`}
                          >
                            <DifficultyDiamonds tiers={[diffTier]} size="xs" />
                            <span className="truncate">{d.version}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="h-8 flex items-center px-1 text-xs text-slate-400">
                      找不到可用的標準模式難度
                    </div>
                  )
                ) : (
                  <div className="h-8 flex items-center px-1 text-xs text-slate-500">
                    滑動唱片右側曲目以選擇難度
                  </div>
                )}

                {launchError && (
                  <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-[10px] px-2.5 py-1.5 line-clamp-2">
                    {launchError}
                  </div>
                )}

                <div className="pt-2 border-t border-white/[0.08] space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMods((m) => ({ ...m, autoPlay: !m.autoPlay }))}
                    style={
                      mods.autoPlay
                        ? {
                            backgroundColor: `${activeSkinUi.accentPrimary}26`,
                            borderColor: activeSkinUi.accentPrimary,
                            color: '#FFFFFF',
                          }
                        : undefined
                    }
                    className={`native-tap h-8 rounded-[10px] text-[11px] font-semibold border whitespace-nowrap ${
                      mods.autoPlay ? '' : 'bg-white/[0.045] border-white/[0.07] text-slate-300'
                    }`}
                  >
                    自動 {mods.autoPlay ? '開' : '關'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkinPickerOpen(true)}
                    className="native-tap h-8 rounded-[10px] text-[12px] font-medium bg-white/[0.07] text-[#E5E5EA] truncate px-2 whitespace-nowrap"
                  >
                    外觀
                  </button>
                  {engine === 'sekai' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setMods((m) => ({
                          ...m,
                          sekaiNoteSpeed: m.sekaiNoteSpeed >= 11.5 ? 7.5 : m.sekaiNoteSpeed + 1,
                        }))
                      }
                      className="native-tap h-8 rounded-[10px] text-[12px] font-mono-num font-medium bg-white/[0.07] text-[#E5E5EA] whitespace-nowrap"
                    >
                      流速 {mods.sekaiNoteSpeed.toFixed(1)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setMods((m) => ({
                          ...m,
                          speedMultiplier:
                            m.speedMultiplier === 1 ? 1.25 : m.speedMultiplier === 1.25 ? 0.75 : 1,
                        }))
                      }
                      className="native-tap h-8 rounded-[10px] text-[12px] font-mono-num font-medium bg-white/[0.07] text-[#E5E5EA] whitespace-nowrap"
                    >
                      倍速 {mods.speedMultiplier}x
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-2">
                  {engine === 'sekai' ? (
                    <>
                      <button
                        type="button"
                        disabled={launching || launchingEditor || !selectedSonolus}
                        onClick={() => void startSonolusPlay()}
                        style={{
                          backgroundColor: activeSkinUi.accentPrimary,
                          color: activeSkinUi.accentOnPrimary,
                        }}
                        className="native-tap h-11 rounded-[12px] disabled:opacity-45 text-[15px] font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        {launching ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            載入中
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 fill-current" />
                            開始遊玩
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={launching || launchingEditor || !selectedSonolus}
                        onClick={() => void openEditorFromSonolus()}
                        className="native-tap h-11 px-4 rounded-[12px] bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-45 text-white text-[13px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        {launchingEditor ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <PenTool className="w-4 h-4" />
                        )}
                        製譜
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={
                          launching ||
                          launchingEditor ||
                          unpackingSet ||
                          !unpackedDiffs[selectedUnpackedIdx]
                        }
                        onClick={() => void startOsuPlay()}
                        style={{
                          backgroundColor: engine === 'taiko' ? '#FF453A' : activeSkinUi.accentSecondary,
                          color: '#FFFFFF',
                        }}
                        className="native-tap h-11 rounded-[12px] disabled:opacity-45 text-[15px] font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        {launching ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            載入中
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 fill-current" />
                            開始遊玩
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={
                          launching ||
                          launchingEditor ||
                          unpackingSet ||
                          !unpackedDiffs[selectedUnpackedIdx]
                        }
                        onClick={() => void openEditorFromOsu()}
                        style={{ borderRadius: activeSkinUi.radiusButton }}
                        className="native-tap h-11 px-3.5 bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        {launchingEditor ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <PenTool className="w-4 h-4" />
                        )}
                        製譜
                      </button>
                    </>
                  )}
                </div>
                </div>
              </div>
            </section>

            {/* Right Column: Desktop & Phone-Landscape Detail & Launch Panel */}
            <aside className="hidden wide:flex wide:flex-col min-h-0 overflow-hidden">
              <DetailPanel
                engine={engine}
                selectedOsuGroup={selectedOsuGroup}
                selectedOsuSet={selectedOsuSet}
                onSelectOsuVariant={(variant) => handleSelectOsuSet(variant, true)}
                unpackedDiffs={unpackedDiffs}
                selectedUnpackedIdx={selectedUnpackedIdx}
                onSelectDiffIdx={setSelectedUnpackedIdx}
                unpackingSet={unpackingSet}
                selectedSonolusGroup={selectedSonolusGroup}
                selectedSonolusVariantIdx={selectedSonolusVariantIdx}
                onSelectSonolusVariantIdx={handleSelectSonolusVariant}
                activeSonolusLevels={activeSonolusLevels}
                activeSonolusVocals={activeSonolusVocals}
                selectedVocalIdx={selectedVocalIdx}
                onSelectVocalIdx={(vIdx) => {
                  setSelectedVocalIdx(vIdx);
                  const nextVocal = activeSonolusVocals[vIdx];
                  if (previewingUrl && nextVocal) togglePreview(nextVocal.bgmUrl);
                }}
                selectedSonolusDiffIdx={selectedSonolusDiffIdx}
                onSelectSonolusDiffIdx={setSelectedSonolusDiffIdx}
                onGenerateUntitledDiffs={
                  selectedSonolusGroup?.server === 'untitled'
                    ? () => void generateUntitledDifficulties(selectedSonolusGroup)
                    : undefined
                }
                generatingUntitled={
                  Boolean(selectedSonolusGroup) &&
                  generatingUntitledKey === selectedSonolusGroup?.groupKey
                }
                clearRecords={clearRecords}
                history={history}
                skinUi={activeSkinUi}
                mods={mods}
                onUpdateMods={setMods}
                onOpenSkinPicker={() => setSkinPickerOpen(true)}
                launching={launching}
                launchingEditor={launchingEditor}
                launchError={launchError}
                previewingUrl={previewingUrl}
                onTogglePreview={togglePreview}
                onStartOsu={() => void startOsuPlay()}
                onStartSonolus={() => void startSonolusPlay()}
                onEditOsu={() => void openEditorFromOsu()}
                onEditSonolus={() => void openEditorFromSonolus()}
                useProxy={!isStaticHost || Boolean(customApiBase || ENV_API_BASE)}
              />
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Portrait Native Bottom Tab Bar (6 Tabs) */}
      <nav
        className="relative z-30 shrink-0 wide:hidden backdrop-blur-2xl border-t pb-[env(safe-area-inset-bottom)] px-safe transition-colors duration-300"
        style={{
          backgroundColor: activeSkinUi.headerBg,
          borderColor: activeSkinUi.borderColor,
        }}
      >
        <div className="grid grid-cols-7 h-13 items-center">
          <button
            type="button"
            onClick={() => {
              setEngine('sekai');
              setActiveTab('library');
            }}
            style={
              activeTab === 'library' && engine === 'sekai'
                ? { color: activeSkinUi.accentPrimary }
                : undefined
            }
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'library' && engine === 'sekai' ? '' : 'text-slate-400'
            }`}
          >
            <Music className="w-[17px] h-[17px]" />
            <span className="text-[9px] font-semibold mt-0.5 whitespace-nowrap">SEKAI</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEngine('osu');
              setActiveTab('library');
            }}
            style={
              activeTab === 'library' && engine === 'osu'
                ? { color: activeSkinUi.accentSecondary }
                : undefined
            }
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'library' && engine === 'osu' ? '' : 'text-slate-400'
            }`}
          >
            <Disc3 className="w-[17px] h-[17px]" />
            <span className="text-[9px] font-semibold mt-0.5 whitespace-nowrap">osu!</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEngine('taiko');
              setActiveTab('library');
            }}
            style={
              activeTab === 'library' && engine === 'taiko'
                ? { color: '#F87171' }
                : undefined
            }
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'library' && engine === 'taiko' ? '' : 'text-slate-400'
            }`}
          >
            <Drum className="w-[17px] h-[17px]" />
            <span className="text-[9px] font-semibold mt-0.5 whitespace-nowrap">太鼓</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('local')}
            style={activeTab === 'local' ? { color: activeSkinUi.accentPrimary } : undefined}
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'local' ? '' : 'text-slate-400'
            }`}
          >
            <FolderOpen className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium mt-0.5">本機</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('community')}
            style={activeTab === 'community' ? { color: activeSkinUi.accentPrimary } : undefined}
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'community' ? '' : 'text-[#8E8E93]'
            }`}
          >
            <Globe2 className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium mt-0.5">社群</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            style={activeTab === 'history' ? { color: activeSkinUi.accentPrimary } : undefined}
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'history' ? '' : 'text-[#8E8E93]'
            }`}
          >
            <Trophy className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium mt-0.5">紀錄</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            style={activeTab === 'settings' ? { color: activeSkinUi.accentPrimary } : undefined}
            className={`native-tap flex flex-col items-center justify-center h-full ${
              activeTab === 'settings' ? '' : 'text-[#8E8E93]'
            }`}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium mt-0.5">設定</span>
          </button>
        </div>
      </nav>

      {/* Results Overlay */}
      {lastResult && (
        <ResultScreen
          result={lastResult}
          skinUi={activeSkinUi}
          onRetry={handleRetryFromResult}
          onBack={() => setLastResult(null)}
        />
      )}

      {/* Local Import Modal */}
      {showImport && (
        <LocalImportModal
          skinUi={activeSkinUi}
          onClose={() => setShowImport(false)}
          onSavedToLocal={(recs) => {
            void refreshLocalCharts();
            if (recs.length > 1) {
              setActiveTab('local');
              setLocalNotice(`已匯入「${recs[0].title}」共 ${recs.length} 個難度版本至匯入/自製分類！`);
            }
          }}
          onPlayOsu={(beatmap, audioBuffer, coverUrl) => {
            setShowImport(false);
            launchPlaySession({ kind: 'osu', beatmap, audioBuffer, coverUrl });
          }}
          onPlaySekai={(chart, audioBuffer, title, artist, difficulty, coverUrl = '') => {
            setShowImport(false);
            launchPlaySession({
              kind: 'sekai',
              chart,
              audioBuffer,
              title,
              artist,
              difficulty,
              coverUrl,
            });
          }}
          onOpenEditor={(payload) => {
            setShowImport(false);
            setEditorSession(payload);
          }}
        />
      )}

      {/* MS-Paint Skin Workshop Modal */}
      {workshopOpen && (
        <SkinWorkshop
          initialSkin={editingSkin}
          user={user}
          onSignIn={async () => {
            const signed = await signInWithGoogleSafe(auth, googleProvider);
            return Boolean(signed);
          }}
          onSaveLocal={handleSaveLocalSkin}
          onPublishShop={handlePublishShopSkin}
          onClose={() => {
            setWorkshopOpen(false);
            setEditingSkin(null);
          }}
        />
      )}

      {/* Quick Multi-Skin Switcher & Manager Modal */}
      <SkinPickerModal
        open={skinPickerOpen}
        skins={manageableSkins}
        activeSkinId={mods.skinId}
        favoriteIds={favoriteSkinIds}
        coins={wallet.coins}
        skinUi={activeSkinUi}
        onClose={() => setSkinPickerOpen(false)}
        onSelectOrBuy={handleBuyOrEquipSkin}
        onToggleFavorite={toggleFavoriteSkin}
        onOpenWorkshop={openWorkshopFromTemplate}
        onGoToShop={() => setActiveTab('settings')}
      />

      {showGlobalCalibrator && (
        <OffsetCalibratorModal
          currentOffsetMs={mods.audioOffsetMs}
          onApplyOffset={(ms) => setMods((m) => ({ ...m, audioOffsetMs: ms }))}
          onClose={() => setShowGlobalCalibrator(false)}
        />
      )}
    </div>
  );
}

interface DetailPanelProps {
  engine: PlayEngine;
  selectedOsuGroup: OsuSongGroup | null;
  selectedOsuSet: OsuBeatmapSet | null;
  onSelectOsuVariant: (set: OsuBeatmapSet) => void;
  unpackedDiffs: OsuUnpackedDiff[];
  selectedUnpackedIdx: number;
  onSelectDiffIdx: (idx: number) => void;
  unpackingSet: boolean;
  selectedSonolusGroup: SonolusSongGroup | null;
  selectedSonolusVariantIdx: number;
  onSelectSonolusVariantIdx: (idx: number) => void;
  activeSonolusLevels: SonolusLevelItem[];
  activeSonolusVocals: SonolusVocalOption[];
  selectedVocalIdx: number;
  onSelectVocalIdx: (idx: number) => void;
  selectedSonolusDiffIdx: number;
  onSelectSonolusDiffIdx: (idx: number) => void;
  onGenerateUntitledDiffs?: () => void;
  generatingUntitled?: boolean;
  clearRecords: ClearRecordsMap;
  history: PlayResult[];
  skinUi: SkinUiTheme;
  mods: GameMods;
  onUpdateMods: React.Dispatch<React.SetStateAction<GameMods>>;
  onOpenSkinPicker: () => void;
  launching: boolean;
  launchingEditor: boolean;
  launchError: string;
  previewingUrl: string | null;
  onTogglePreview: (url: string) => void;
  onStartOsu: () => void;
  onStartSonolus: () => void;
  onEditOsu: () => void;
  onEditSonolus: () => void;
  useProxy?: boolean;
}

const SEKAI_DIFF_BADGE: Record<string, string> = {
  EASY: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15',
  NORMAL: 'text-sky-300 border-sky-400/40 bg-sky-500/15',
  HARD: 'text-amber-300 border-amber-400/40 bg-amber-500/15',
  EXPERT: 'text-rose-300 border-rose-400/40 bg-rose-500/15',
  MASTER: 'text-purple-300 border-purple-400/50 bg-purple-500/20',
  APPEND: 'text-fuchsia-300 border-fuchsia-400/50 bg-fuchsia-500/20',
};

const DetailPanel: React.FC<DetailPanelProps> = ({
  engine,
  selectedOsuGroup,
  selectedOsuSet,
  onSelectOsuVariant,
  unpackedDiffs,
  selectedUnpackedIdx,
  onSelectDiffIdx,
  unpackingSet,
  selectedSonolusGroup,
  selectedSonolusVariantIdx,
  onSelectSonolusVariantIdx,
  activeSonolusLevels,
  activeSonolusVocals,
  selectedVocalIdx,
  onSelectVocalIdx,
  selectedSonolusDiffIdx,
  onSelectSonolusDiffIdx,
  onGenerateUntitledDiffs,
  generatingUntitled,
  clearRecords,
  history,
  skinUi,
  mods,
  onUpdateMods,
  onOpenSkinPicker,
  launching,
  launchingEditor,
  launchError,
  previewingUrl,
  onTogglePreview,
  onStartOsu,
  onStartSonolus,
  onEditOsu,
  onEditSonolus,
  useProxy = true,
}) => {
  const activeSkin = getSkinConfig(mods.skinId);

  if (engine === 'osu' || engine === 'taiko') {
    const isTaikoMode = engine === 'taiko';
    const modeAccent = isTaikoMode ? '#EF4444' : skinUi.accentSecondary;
    if (!selectedOsuSet) {
      return (
        <div
          className="backdrop-blur-2xl border overflow-hidden"
          style={{
            backgroundColor: skinUi.surfaceBg,
            borderColor: skinUi.borderColor,
            borderRadius: skinUi.radiusCard,
          }}
        >
          <img src={STAGE_BG} alt="Rhythm Stage" className="w-full h-56 object-cover opacity-50" />
          <div className="p-6 text-center text-sm text-[#8E8E93]">
            選擇歌曲開始遊玩
          </div>
        </div>
      );
    }

    const activeDiff = unpackedDiffs[selectedUnpackedIdx];
    const osuSongDiamonds = isTaikoMode
      ? getTaikoDiamonds(selectedOsuSet, clearRecords, history)
      : getOsuDiamonds(selectedOsuSet, clearRecords, history);

    return (
      <div
        className="backdrop-blur-2xl border overflow-hidden flex flex-col max-h-full transition-colors duration-300"
        style={{
          backgroundColor: skinUi.surfaceElevated,
          borderColor: skinUi.borderColor,
          borderRadius: skinUi.radiusCard,
        }}
      >
        <div className="relative h-44 compact-landscape:h-20 shrink-0 overflow-hidden">
          <CoverImage
            src={selectedOsuSet.coverUrl}
            alt={selectedOsuSet.title}
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(to top, ${skinUi.surfaceElevated} 4%, rgba(13,15,22,0.55) 60%, transparent 100%)`,
            }}
          />
          <div className="absolute bottom-3.5 compact-landscape:bottom-2 left-5 compact-landscape:left-3.5 right-5 compact-landscape:right-3.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div
                className="text-xs compact-landscape:text-[11px] font-semibold"
                style={{ color: modeAccent }}
              >
                {isTaikoMode ? '太鼓達人 osu!taiko' : 'osu! Standard'} · {selectedOsuSet.creator}
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-display text-xl sm:text-2xl compact-landscape:text-base font-black tracking-tight text-white truncate">
                  {selectedOsuSet.title}
                </h2>
                <DifficultyDiamonds tiers={osuSongDiamonds} size="sm" />
              </div>
              <p className="text-xs compact-landscape:text-[11px] text-slate-300 truncate">
                {selectedOsuSet.artist} · {Math.round(selectedOsuSet.bpm)} BPM
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTogglePreview(selectedOsuSet.previewUrl)}
              style={{ borderRadius: skinUi.radiusButton }}
              className="native-tap min-h-[40px] compact-landscape:min-h-[34px] px-3.5 compact-landscape:px-2.5 bg-black/55 hover:bg-black/75 border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shrink-0 whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4" style={{ color: skinUi.accentSecondary }} />
              {previewingUrl === selectedOsuSet.previewUrl ? '停止試聽' : '試聽'}
            </button>
          </div>
        </div>

        {/* Scrollable Middle: Variants & Difficulty Picker */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 compact-landscape:px-3.5 py-3.5 compact-landscape:py-2 space-y-3.5 compact-landscape:space-y-2">
          {selectedOsuGroup && selectedOsuGroup.variants.length > 1 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs compact-landscape:text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                  <Mic2 className="w-3.5 h-3.5" style={{ color: skinUi.accentSecondary }} />
                  版本 · {selectedOsuGroup.variants.length}
                </div>
                <span className="text-[10px] text-slate-500 shrink-0">左右滑動選擇</span>
              </div>
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
                {selectedOsuGroup.variants.map((variant) => {
                  const isSel = selectedOsuSet.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => onSelectOsuVariant(variant)}
                      style={
                        isSel
                          ? {
                              backgroundColor: `${skinUi.accentSecondary}28`,
                              borderColor: skinUi.accentSecondary,
                              color: '#FFFFFF',
                              borderRadius: skinUi.radiusButton,
                            }
                          : { borderRadius: skinUi.radiusButton }
                      }
                      className={`native-tap px-3 py-1.5 border text-xs font-semibold transition-colors shrink-0 whitespace-nowrap max-w-[210px] truncate ${
                        isSel
                          ? ''
                          : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {variant.artist}（{variant.creator}）
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2 compact-landscape:space-y-1">
            <div className="text-xs compact-landscape:text-[11px] font-semibold text-slate-400">
              難度
            </div>
            {unpackingSet ? (
              <div className="py-5 compact-landscape:py-3 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: skinUi.accentSecondary }} />
                正在從網路鏡像下載並解壓譜面...
              </div>
            ) : unpackedDiffs.length > 0 ? (
              <div className="space-y-1.5 compact-landscape:space-y-1 pr-0.5">
                {unpackedDiffs.map((d, idx) => {
                  const isSel = idx === selectedUnpackedIdx;
                  const diffTier = isTaikoMode
                    ? getTaikoDiffTier(selectedOsuSet, d.version, clearRecords, history)
                    : getOsuDiffTier(selectedOsuSet, d.version, clearRecords, history);
                  return (
                    <button
                      key={d.filename}
                      type="button"
                      onClick={() => onSelectDiffIdx(idx)}
                      style={{ borderRadius: skinUi.radiusButton }}
                      className={`native-tap w-full text-left px-3.5 py-2.5 compact-landscape:py-1.5 border flex items-center justify-between gap-2 ${
                        isSel
                          ? isTaikoMode
                            ? 'bg-red-500/20 border-red-400/75 text-white'
                            : 'bg-pink-500/18 border-pink-400/70 text-white'
                          : 'bg-white/[0.035] border-white/[0.07] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <DifficultyDiamonds tiers={[diffTier]} size="sm" />
                        <span className="text-sm compact-landscape:text-xs font-semibold truncate">
                          {d.version}
                        </span>
                      </span>
                      <span className="font-mono-num text-xs compact-landscape:text-[11px] text-slate-400 shrink-0">
                        {isTaikoMode
                          ? `${d.mode === 1 ? '原生太鼓' : '標準轉製'} · OD ${d.od}`
                          : `AR ${d.ar} · CS ${d.cs} · OD ${d.od}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-400 py-2">找不到可用的譜面難度</div>
            )}
          </div>
        </div>

        {/* Dedicated Bottom Action Dock (Never crowded by Difficulty Picker) */}
        <div className="shrink-0 border-t border-white/[0.08] px-5 compact-landscape:px-3.5 pt-3 compact-landscape:pt-2 pb-5 compact-landscape:pb-3 space-y-2.5 compact-landscape:space-y-1.5">
          <div className="grid grid-cols-3 gap-2 compact-landscape:gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateMods((m) => ({ ...m, autoPlay: !m.autoPlay }))}
              style={{ borderRadius: skinUi.radiusButton }}
              className={`native-tap h-10 compact-landscape:h-8 text-xs compact-landscape:text-[11px] font-semibold border whitespace-nowrap ${
                mods.autoPlay
                  ? 'bg-pink-500/20 border-pink-400/70 text-pink-200'
                  : 'bg-white/[0.04] border-white/[0.07] text-slate-300'
              }`}
            >
              自動 {mods.autoPlay ? '開' : '關'}
            </button>
            <button
              type="button"
              onClick={onOpenSkinPicker}
              style={{ borderRadius: skinUi.radiusButton }}
              className="native-tap h-10 compact-landscape:h-8 text-xs compact-landscape:text-[11px] font-medium bg-white/[0.07] text-[#E5E5EA] truncate px-2 whitespace-nowrap"
            >
              外觀
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateMods((m) => ({
                  ...m,
                  speedMultiplier:
                    m.speedMultiplier === 1 ? 1.25 : m.speedMultiplier === 1.25 ? 0.75 : 1,
                }))
              }
              style={{ borderRadius: skinUi.radiusButton }}
              className="native-tap h-10 compact-landscape:h-8 text-xs compact-landscape:text-[11px] font-mono-num font-semibold border bg-white/[0.04] border-white/[0.07] text-slate-200 whitespace-nowrap"
            >
              倍速 {mods.speedMultiplier}x
            </button>
          </div>

          {launchError && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-[12px] px-3 py-2">
              {launchError}
            </div>
          )}

          <div className="grid grid-cols-[1fr_auto] gap-2.5 compact-landscape:gap-2">
            <button
              type="button"
              disabled={launching || launchingEditor || unpackingSet || !activeDiff}
              onClick={onStartOsu}
              style={{
                backgroundColor: modeAccent,
                color: '#FFFFFF',
                borderRadius: skinUi.radiusButton,
                boxShadow: isTaikoMode
                  ? '0 6px 20px rgba(239, 68, 68, 0.34)'
                  : `0 6px 20px ${skinUi.cdGlowColor}`,
              }}
              className="native-tap h-12 compact-landscape:h-10 disabled:opacity-50 font-black flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {launching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  載入譜面中...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  開始遊玩
                </>
              )}
            </button>
            <button
              type="button"
              disabled={launching || launchingEditor || unpackingSet || !activeDiff}
              onClick={onEditOsu}
              style={{ borderRadius: skinUi.radiusButton }}
              className="native-tap h-12 compact-landscape:h-10 px-4 bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-45 text-white text-[13px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {launchingEditor ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PenTool className="w-4 h-4" />
              )}
              製譜
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Sonolus / Project Sekai Detail
  const activeLevel = activeSonolusLevels[selectedSonolusDiffIdx] || activeSonolusLevels[0] || null;

  if (!selectedSonolusGroup || !activeLevel) {
    return (
      <div
        className="backdrop-blur-2xl border overflow-hidden"
        style={{
          backgroundColor: skinUi.surfaceBg,
          borderColor: skinUi.borderColor,
          borderRadius: skinUi.radiusCard,
        }}
      >
        <img src={STAGE_BG} alt="SEKAI Stage" className="w-full h-56 object-cover opacity-50" />
        <div className="p-6 text-center text-sm text-slate-400">
          從左側選擇歌曲開始遊玩
        </div>
      </div>
    );
  }

  const activeVocal = activeSonolusVocals[selectedVocalIdx] || activeSonolusVocals[0] || null;
  const activeBgmUrl = activeVocal ? activeVocal.bgmUrl : activeLevel.bgmUrl;
  const songDiamonds = getSonolusDiamonds(activeSonolusLevels, clearRecords, history);

  return (
    <div
      className="backdrop-blur-2xl border overflow-hidden flex flex-col max-h-full transition-colors duration-300"
      style={{
        backgroundColor: skinUi.surfaceElevated,
        borderColor: skinUi.borderColor,
        borderRadius: skinUi.radiusCard,
      }}
    >
      <div className="relative h-44 compact-landscape:h-20 shrink-0 overflow-hidden">
        <CoverImage
          src={selectedSonolusGroup.coverUrl}
          alt={selectedSonolusGroup.title}
          proxy={useProxy && !selectedSonolusGroup.coverUrl.includes('storage.sekai.best')}
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to top, ${skinUi.surfaceElevated} 4%, rgba(13,15,22,0.55) 60%, transparent 100%)`,
          }}
        />
        <div className="absolute bottom-3.5 compact-landscape:bottom-2 left-5 compact-landscape:left-3.5 right-5 compact-landscape:right-3.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div
              className="text-xs compact-landscape:text-[11px] font-semibold"
              style={{ color: skinUi.accentPrimary }}
            >
              世界企劃 SEKAI · {activeLevel.difficultyTag} Lv.{activeLevel.rating}
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-xl sm:text-2xl compact-landscape:text-base font-black tracking-tight text-white truncate">
                {selectedSonolusGroup.title}
              </h2>
              <DifficultyDiamonds tiers={songDiamonds} size="sm" />
            </div>
            <p className="text-xs compact-landscape:text-[11px] text-slate-300 truncate">
              {selectedSonolusGroup.artists}
              {activeVocal?.singers ? ` · 演唱：${activeVocal.singers}` : ''}
            </p>
          </div>
          {activeBgmUrl && (
            <button
              type="button"
              onClick={() => onTogglePreview(activeBgmUrl)}
              style={{ borderRadius: skinUi.radiusButton }}
              className="native-tap min-h-[40px] compact-landscape:min-h-[34px] px-3.5 compact-landscape:px-2.5 bg-black/55 hover:bg-black/75 border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shrink-0 whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4" style={{ color: skinUi.accentPrimary }} />
              {previewingUrl === activeBgmUrl ? '停止試聽' : '試聽'}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Middle: Vocals, Variants & Difficulty Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 compact-landscape:px-3.5 py-3.5 compact-landscape:py-2 space-y-3.5 compact-landscape:space-y-2">
        {/* Post-Selection Singer / Vocal Switcher for SEKAI */}
        {activeSonolusVocals.length > 1 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs compact-landscape:text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                <Mic2 className="w-3.5 h-3.5" style={{ color: skinUi.accentPrimary }} />
                版本 · {activeSonolusVocals.length}
              </div>
              <span className="text-[10px] text-slate-500 shrink-0">左右滑動選擇</span>
            </div>
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
              {activeSonolusVocals.map((v, vIdx) => {
                const isSel = vIdx === selectedVocalIdx;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectVocalIdx(vIdx)}
                    style={
                      isSel
                        ? {
                            backgroundColor: `${skinUi.accentPrimary}28`,
                            borderColor: skinUi.accentPrimary,
                            color: '#FFFFFF',
                            borderRadius: skinUi.radiusButton,
                          }
                        : { borderRadius: skinUi.radiusButton }
                    }
                    className={`native-tap px-3 py-1.5 border text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                      isSel
                        ? ''
                        : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {v.singers && v.singers !== v.caption ? `${v.caption} (${v.singers})` : v.caption}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Post-Selection Variant Switcher for Untitled */}
        {selectedSonolusGroup.variants && selectedSonolusGroup.variants.length > 1 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs compact-landscape:text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                <Mic2 className="w-3.5 h-3.5" style={{ color: skinUi.accentPrimary }} />
                版本 · {selectedSonolusGroup.variants.length}
              </div>
              <span className="text-[10px] text-slate-500 shrink-0">左右滑動選擇</span>
            </div>
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
              {selectedSonolusGroup.variants.map((vr, vIdx) => {
                const isSel = vIdx === selectedSonolusVariantIdx;
                return (
                  <button
                    key={vr.variantKey}
                    type="button"
                    onClick={() => onSelectSonolusVariantIdx(vIdx)}
                    style={
                      isSel
                        ? {
                            backgroundColor: `${skinUi.accentPrimary}28`,
                            borderColor: skinUi.accentPrimary,
                            color: '#FFFFFF',
                            borderRadius: skinUi.radiusButton,
                          }
                        : { borderRadius: skinUi.radiusButton }
                    }
                    className={`native-tap px-3 py-1.5 border text-xs font-semibold transition-colors shrink-0 whitespace-nowrap max-w-[210px] truncate ${
                      isSel
                        ? ''
                        : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {vr.singerLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Difficulty Selector inside song detail */}
        <div className="space-y-2 compact-landscape:space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs compact-landscape:text-[11px] font-semibold text-slate-400">
              難度
            </div>
            {onGenerateUntitledDiffs && (
              <button
                type="button"
                disabled={generatingUntitled}
                onClick={onGenerateUntitledDiffs}
                style={{
                  borderColor: `${skinUi.accentPrimary}66`,
                  backgroundColor: `${skinUi.accentPrimary}1C`,
                }}
                className="native-tap h-7 px-2.5 rounded-lg border text-[11px] font-bold text-teal-200 flex items-center gap-1 shrink-0 whitespace-nowrap disabled:opacity-50"
              >
                {generatingUntitled ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Wand2 className="w-3 h-3" />
                )}
                {generatingUntitled ? '分析音軌生譜中...' : 'AI 自動生成 4 難度'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 compact-landscape:gap-1">
            {activeSonolusLevels.map((lvl, idx) => {
              const isSel = idx === selectedSonolusDiffIdx;
              const badgeCls =
                SEKAI_DIFF_BADGE[lvl.difficultyTag.toUpperCase()] ||
                'text-teal-300 border-teal-400/40 bg-teal-500/15';
              const diffTier = getSonolusDiffTier(lvl, clearRecords, history);
              return (
                <button
                  key={lvl.name}
                  type="button"
                  onClick={() => onSelectSonolusDiffIdx(idx)}
                  style={{ borderRadius: skinUi.radiusButton }}
                  className={`native-tap py-2 compact-landscape:py-1.5 px-1.5 border text-center ${
                    isSel
                      ? `${badgeCls} ring-1 ring-white/40`
                      : 'bg-white/[0.035] border-white/[0.07] text-slate-400 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1">
                    <DifficultyDiamonds tiers={[diffTier]} size="xs" />
                    <span className="text-[10px] font-bold tracking-wide truncate">
                      {lvl.difficultyTag}
                    </span>
                  </div>
                  <div className="font-mono-num text-xs compact-landscape:text-[11px] font-bold mt-0.5">
                    Lv.{lvl.rating}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dedicated Bottom Action Dock (Separated cleanly from Difficulty Chips) */}
      <div className="shrink-0 border-t border-white/[0.08] px-5 compact-landscape:px-3.5 pt-3 compact-landscape:pt-2 pb-5 compact-landscape:pb-3 space-y-2.5 compact-landscape:space-y-1.5">
        <div className="grid grid-cols-3 gap-2 compact-landscape:gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateMods((m) => ({ ...m, autoPlay: !m.autoPlay }))}
            style={
              mods.autoPlay
                ? {
                    backgroundColor: `${skinUi.accentPrimary}26`,
                    borderColor: skinUi.accentPrimary,
                    color: '#FFFFFF',
                    borderRadius: skinUi.radiusButton,
                  }
                : { borderRadius: skinUi.radiusButton }
            }
            className={`native-tap h-10 compact-landscape:h-8 text-xs compact-landscape:text-[11px] font-semibold border whitespace-nowrap ${
              mods.autoPlay ? '' : 'bg-white/[0.04] border-white/[0.07] text-slate-300'
            }`}
          >
            自動 {mods.autoPlay ? '開' : '關'}
          </button>
          <button
            type="button"
            onClick={onOpenSkinPicker}
            style={{ borderRadius: skinUi.radiusButton }}
            className="native-tap h-10 compact-landscape:h-8 text-xs compact-landscape:text-[11px] font-medium bg-white/[0.07] text-[#E5E5EA] truncate px-2 whitespace-nowrap"
          >
            外觀
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateMods((m) => ({
                ...m,
                sekaiNoteSpeed: m.sekaiNoteSpeed >= 11.5 ? 7.5 : m.sekaiNoteSpeed + 1,
              }))
            }
            style={{ borderRadius: skinUi.radiusButton }}
            className="native-tap h-10 compact-landscape:h-8 text-xs compact-landscape:text-[11px] font-mono-num font-semibold border bg-white/[0.04] border-white/[0.07] text-slate-200 whitespace-nowrap"
          >
            流速 {mods.sekaiNoteSpeed.toFixed(1)}
          </button>
        </div>

        {launchError && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-[12px] px-3 py-2">
            {launchError}
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-2.5 compact-landscape:gap-2">
          <button
            type="button"
            disabled={launching || launchingEditor}
            onClick={onStartSonolus}
            style={{
              backgroundColor: skinUi.accentPrimary,
              color: skinUi.accentOnPrimary,
              borderRadius: skinUi.radiusButton,
              boxShadow: `0 6px 20px ${skinUi.cdGlowColor}`,
            }}
            className="native-tap h-12 compact-landscape:h-10 disabled:opacity-50 font-black flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {launching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                正在下載譜面...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                開始遊玩
              </>
            )}
          </button>
          <button
            type="button"
            disabled={launching || launchingEditor}
            onClick={onEditSonolus}
            style={{ borderRadius: skinUi.radiusButton }}
            className="native-tap h-12 compact-landscape:h-10 px-4 bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-45 text-white text-[13px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {launchingEditor ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <PenTool className="w-4 h-4" />
            )}
            製譜
          </button>
        </div>
      </div>
    </div>
  );
};

const SettingToggle: React.FC<{
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, desc, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4">
    <div className="min-w-0">
      <div className="text-sm font-medium text-white">{label}</div>
      <div className="text-xs text-slate-400 mt-0.5">{desc}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="shrink-0 focus:outline-none"
    >
      <div
        className={`w-[51px] h-[31px] rounded-full transition-colors p-[2px] ${
          checked ? 'bg-[#34C759]' : 'bg-[#787880]/40'
        }`}
      >
        <div
          className={`w-[27px] h-[27px] rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-[20px]' : 'translate-x-0'
          }`}
        />
      </div>
    </button>
  </div>
);
