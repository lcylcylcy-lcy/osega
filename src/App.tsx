import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Play,
  Square,
  Upload,
  SlidersHorizontal,
  Trophy,
  Music,
  ChevronLeft,
  ChevronRight,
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
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import type {
  CommunityChartDoc,
  CustomSkinDoc,
  EditorSongSource,
  GameMods,
  LibraryEngine,
  OsuBeatmapSet,
  OsuUnpackedDiff,
  ParsedOsuBeatmap,
  ParsedSekaiChart,
  PlayResult,
  SonolusLevelItem,
  SonolusServerKey,
  SonolusSongGroup,
} from './types/rhythm';
import { parseOsuBeatmap } from './utils/osuParser';
import { parseSonolusLevelData, parseSusChart } from './utils/sonolusParser';
import { rhythmAudio } from './utils/soundFx';
import {
  FREE_STARTER_SKIN_IDS,
  getSkinConfig,
  HIT_EFFECTS,
  NOTE_SKINS,
  setDynamicSkins,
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
} from './utils/staticSekaiClient';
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
import { SekaiCanvas } from './components/SekaiCanvas';
import { ResultScreen } from './components/ResultScreen';
import { LocalImportModal } from './components/LocalImportModal';
import { ChartEditor } from './components/ChartEditor';
import { SkinWorkshop } from './components/SkinWorkshop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  API_BASE_STORAGE_KEY,
  DEFAULT_BACKEND_URL,
  ENV_API_BASE,
  getSavedApiBase,
  IS_KNOWN_STATIC_HOST,
} from './utils/apiBase';

const STAGE_BG = `${import.meta.env.BASE_URL}src/assets/images/rhythm_stage_bg_1796913686639.jpg`;
const RESULTS_STORAGE_KEY = 'beatstage_results_v1';
const MODS_STORAGE_KEY = 'beatstage_mods_v1';
const WALLET_STORAGE_KEY = 'osega_wallet_v1';
const CUSTOM_SKINS_STORAGE_KEY = 'osega_custom_skins_v1';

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

function getSonolusBaseKey(item: SonolusLevelItem, server: SonolusServerKey): string {
  if (server === 'sekai') {
    const stripped = item.name.replace(/-(easy|normal|hard|expert|master|append)$/i, '');
    if (stripped !== item.name) return stripped;
    return `${item.title.trim().toLowerCase()}::${item.artists.trim().toLowerCase()}`;
  }
  return item.name;
}

function groupSonolusItems(
  items: SonolusLevelItem[],
  server: SonolusServerKey
): SonolusSongGroup[] {
  const map = new Map<string, SonolusSongGroup>();
  for (const item of items) {
    const key = getSonolusBaseKey(item, server);
    const existing = map.get(key);
    if (existing) {
      if (!existing.levels.some((l) => l.name === item.name)) {
        existing.levels.push(item);
      }
      if (!existing.coverUrl && item.coverUrl) existing.coverUrl = item.coverUrl;
      if (!existing.bgmUrl && item.bgmUrl) existing.bgmUrl = item.bgmUrl;
    } else {
      map.set(key, {
        groupKey: key,
        server: item.server,
        title: item.title,
        artists: item.artists,
        author: item.author,
        coverUrl: item.coverUrl,
        bgmUrl: item.bgmUrl,
        levels: [item],
      });
    }
  }
  const groups = Array.from(map.values());
  for (const g of groups) {
    g.levels.sort((a, b) => {
      const oa = SEKAI_DIFF_ORDER[a.difficultyTag.toUpperCase()] ?? 99;
      const ob = SEKAI_DIFF_ORDER[b.difficultyTag.toUpperCase()] ?? 99;
      if (oa !== ob) return oa - ob;
      return (a.rating || 0) - (b.rating || 0);
    });
  }
  return groups;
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
};

type ActiveSession =
  | {
      kind: 'osu';
      beatmap: ParsedOsuBeatmap;
      audioBuffer: AudioBuffer;
      coverUrl: string;
      returnToEditor?: boolean;
    }
  | {
      kind: 'sekai';
      chart: ParsedSekaiChart;
      audioBuffer: AudioBuffer;
      title: string;
      artist: string;
      difficulty: string;
      coverUrl: string;
      returnToEditor?: boolean;
    };

type MainTab = 'library' | 'community' | 'history' | 'settings';

export default function App() {
  return (
    <ErrorBoundary>
      <BeatStageApp />
    </ErrorBoundary>
  );
}

function BeatStageApp() {
  const [engine, setEngine] = useState<LibraryEngine>('sekai');
  const [activeTab, setActiveTab] = useState<MainTab>('library');

  // Firebase Auth
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Search & Library state
  const [query, setQuery] = useState('');
  const [osuStatus, setOsuStatus] = useState<'ranked' | 'loved' | 'all'>('ranked');
  const [sonolusServer, setSonolusServer] = useState<SonolusServerKey>('sekai');

  const [osuItems, setOsuItems] = useState<OsuBeatmapSet[]>([]);
  const [sonolusItems, setSonolusItems] = useState<SonolusLevelItem[]>([]);
  const [libraryPage, setLibraryPage] = useState(0);
  const [osuHasMore, setOsuHasMore] = useState(false);
  const [sonolusPageCount, setSonolusPageCount] = useState(1);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');
  const songListRef = useRef<HTMLDivElement | null>(null);
  const osuReqIdRef = useRef(0);
  const sonolusReqIdRef = useRef(0);
  const selectingOsuIdRef = useRef<number | null>(null);

  // Community charts state
  const [communityCharts, setCommunityCharts] = useState<CommunityChartDoc[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [communityError, setCommunityError] = useState('');

  // Selected items & unpacked osu diffs
  const [selectedOsuSet, setSelectedOsuSet] = useState<OsuBeatmapSet | null>(null);
  const [unpackedDiffs, setUnpackedDiffs] = useState<OsuUnpackedDiff[]>([]);
  const [selectedUnpackedIdx, setSelectedUnpackedIdx] = useState(0);
  const [unpackingSet, setUnpackingSet] = useState(false);
  const [selectedSonolusGroup, setSelectedSonolusGroup] = useState<SonolusSongGroup | null>(null);
  const [selectedSonolusDiffIdx, setSelectedSonolusDiffIdx] = useState(0);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const selectedSonolus: SonolusLevelItem | null = selectedSonolusGroup
    ? selectedSonolusGroup.levels[selectedSonolusDiffIdx] || selectedSonolusGroup.levels[0] || null
    : null;

  const sonolusGroups = React.useMemo(
    () => groupSonolusItems(sonolusItems, sonolusServer),
    [sonolusItems, sonolusServer]
  );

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
  const [skinFilter, setSkinFilter] = useState<'all' | 'owned' | 'community'>('all');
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
  const [editorSession, setEditorSession] = useState<{
    song: EditorSongSource;
    audioBuffer: AudioBuffer;
    initialEngine: LibraryEngine;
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

  const isWideLayout = () =>
    typeof window !== 'undefined' &&
    (window.innerWidth >= 1024 ||
      (window.innerWidth > window.innerHeight && window.innerWidth >= 540));

  useEffect(() => {
    const onResize = () => {
      if (isWideLayout()) {
        setMobileDetailOpen(false);
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const launchPlaySession = (session: ActiveSession) => {
    lastLaunchedSessionRef.current = session;
    setActiveSession(session);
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

  useEffect(() => {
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
            setWallet((local) => ({
              coins: Math.max(local.coins, remote.coins),
              ownedSkinIds: Array.from(
                new Set([
                  ...FREE_STARTER_SKIN_IDS,
                  ...local.ownedSkinIds,
                  ...remote.ownedSkinIds,
                ])
              ),
            }));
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

  const isSkinOwned = (skin: Pick<NoteSkinConfig, 'id' | 'price' | 'authorName'> & { authorId?: string }) => {
    if (skin.price <= 0) return true;
    if (wallet.ownedSkinIds.includes(skin.id)) return true;
    if (localCustomSkins.some((s) => s.id === skin.id)) return true;
    if (user && skin.authorId === user.uid) return true;
    return false;
  };

  const ownedSkinsList: NoteSkinConfig[] = React.useMemo(() => {
    const allMap = new Map<string, NoteSkinConfig>();
    for (const s of NOTE_SKINS) allMap.set(s.id, s);
    for (const s of localCustomSkins) allMap.set(s.id, s);
    for (const s of communitySkins) {
      if (!allMap.has(s.id)) allMap.set(s.id, s);
    }
    return Array.from(allMap.values()).filter((s) => isSkinOwned(s as NoteSkinConfig & { authorId?: string }));
  }, [localCustomSkins, communitySkins, wallet.ownedSkinIds, user]);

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

  const fetchOsuLibrary = async (
    searchQuery: string,
    statusFilter = osuStatus,
    page = 0
  ) => {
    const reqId = ++osuReqIdRef.current;
    try {
      setLoadingList(true);
      setListError('');
      const safePage = Math.max(0, page);
      const offset = safePage * OSU_PAGE_SIZE;
      let items: OsuBeatmapSet[] = [];
      let hasMore = false;
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);
      if (isStaticHost && !hasCustomBackend) {
        items = await searchOsuDirect(searchQuery, statusFilter, OSU_PAGE_SIZE, offset);
        hasMore = items.length >= OSU_PAGE_SIZE;
      } else {
        try {
          const params = new URLSearchParams({
            q: searchQuery,
            mode: '0',
            status: statusFilter,
            offset: String(offset),
            limit: String(OSU_PAGE_SIZE),
          });
          const json = await fetchJsonSafe<{ items?: OsuBeatmapSet[]; hasMore?: boolean }>(
            apiUrl(`/api/osu/search?${params.toString()}`),
            '搜尋 osu! 曲庫失敗'
          );
          items = json.items || [];
          hasMore = typeof json.hasMore === 'boolean' ? json.hasMore : items.length >= OSU_PAGE_SIZE;
        } catch (err) {
          if (err instanceof BackendUnavailableError) {
            setIsStaticHost(true);
            items = await searchOsuDirect(searchQuery, statusFilter, OSU_PAGE_SIZE, offset);
            hasMore = items.length >= OSU_PAGE_SIZE;
          } else {
            throw err;
          }
        }
      }
      if (reqId !== osuReqIdRef.current) return;
      setOsuItems(items);
      setOsuHasMore(hasMore);
      if (
        items.length > 0 &&
        !selectedOsuSet &&
        isWideLayout()
      ) {
        void handleSelectOsuSet(items[0], false);
      }
    } catch (err) {
      if (reqId !== osuReqIdRef.current) return;
      setListError(getErrMsg(err, '搜尋 osu! 曲庫失敗'));
    } finally {
      if (reqId === osuReqIdRef.current) {
        setLoadingList(false);
      }
    }
  };

  const fetchSonolusLibrary = async (
    searchQuery: string,
    serverKey = sonolusServer,
    page = 0
  ) => {
    const reqId = ++sonolusReqIdRef.current;
    try {
      setLoadingList(true);
      setListError('');
      const safePage = Math.max(0, page);
      const hasCustomBackend = Boolean(customApiBase || ENV_API_BASE);

      const trimmedQuery = searchQuery.trim();
      const useStaticDirect =
        (isStaticHost && !hasCustomBackend) ||
        (IS_KNOWN_STATIC_HOST && !customApiBase);

      let items: SonolusLevelItem[] = [];
      let pageCount = 1;
      if (useStaticDirect) {
        try {
          const res =
            serverKey === 'sekai'
              ? await searchStaticSekaiLibrary(searchQuery, safePage)
              : await searchStaticUntitledLibrary(searchQuery, safePage);
          items = res.items;
          pageCount = res.pageCount;

          // If static SEKAI search yields 0 hits for a localized query (e.g. EN/TC title),
          // only accept the hosted backend response if it actually filtered (<400 pages).
          if (serverKey === 'sekai' && trimmedQuery && items.length === 0 && hasCustomBackend) {
            try {
              const params = new URLSearchParams({
                server: serverKey,
                q: searchQuery,
                page: String(safePage),
              });
              const json = await fetchJsonSafe<{ pageCount?: number; items?: SonolusLevelItem[] }>(
                apiUrl(`/api/sonolus/search?${params.toString()}`),
                '搜尋世界企劃曲庫失敗'
              );
              const pc = typeof json.pageCount === 'number' ? json.pageCount : 1;
              if (Array.isArray(json.items) && json.items.length > 0 && pc < 400) {
                items = json.items;
                pageCount = pc;
              }
            } catch {
              // Keep static empty result if fallback backend is sleeping or unavailable
            }
          }
        } catch (staticErr) {
          if (hasCustomBackend) {
            const params = new URLSearchParams({
              server: serverKey,
              q: searchQuery,
              page: String(safePage),
            });
            const json = await fetchJsonSafe<{ pageCount?: number; items?: SonolusLevelItem[] }>(
              apiUrl(`/api/sonolus/search?${params.toString()}`),
              '搜尋世界企劃曲庫失敗'
            );
            items = json.items || [];
            pageCount = typeof json.pageCount === 'number' ? json.pageCount : 1;
          } else {
            throw staticErr;
          }
        }
      } else {
        try {
          const params = new URLSearchParams({
            server: serverKey,
            q: searchQuery,
            page: String(safePage),
          });
          const json = await fetchJsonSafe<{ pageCount?: number; items?: SonolusLevelItem[] }>(
            apiUrl(`/api/sonolus/search?${params.toString()}`),
            '搜尋世界企劃曲庫失敗'
          );
          setIsStaticHost(false);
          items = json.items || [];
          pageCount = typeof json.pageCount === 'number' ? json.pageCount : 1;
          // Guard against empty results OR an outdated backend ignoring keywords and returning all pages
          const backendIgnoredQuery =
            Boolean(trimmedQuery) &&
            (items.length === 0 ||
              (serverKey === 'sekai' && pageCount >= 400) ||
              (serverKey === 'untitled' && pageCount >= 100));
          if (backendIgnoredQuery) {
            const fallbackRes =
              serverKey === 'sekai'
                ? await searchStaticSekaiLibrary(searchQuery, safePage)
                : await searchStaticUntitledLibrary(searchQuery, safePage);
            if (
              fallbackRes.items.length > 0 ||
              (serverKey === 'sekai' && pageCount >= 400) ||
              (serverKey === 'untitled' && pageCount >= 100)
            ) {
              items = fallbackRes.items;
              pageCount = fallbackRes.pageCount;
            }
          }
        } catch (err) {
          if (err instanceof BackendUnavailableError) {
            setIsStaticHost(true);
          }
          if (err instanceof BackendUnavailableError || serverKey === 'sekai') {
            const res =
              serverKey === 'sekai'
                ? await searchStaticSekaiLibrary(searchQuery, safePage)
                : await searchStaticUntitledLibrary(searchQuery, safePage);
            items = res.items;
            pageCount = res.pageCount;
          } else {
            throw err;
          }
        }
      }

      if (reqId !== sonolusReqIdRef.current) return;
      setSonolusItems(items);
      setSonolusPageCount(pageCount);
      const groups = groupSonolusItems(items, serverKey);
      if (
        groups.length > 0 &&
        (!selectedSonolusGroup ||
          selectedSonolusGroup.server !== serverKey ||
          !groups.some((g) => g.groupKey === selectedSonolusGroup.groupKey))
      ) {
        setSelectedSonolusGroup(groups[0]);
        setSelectedSonolusDiffIdx(pickPreferredDiffIdx(groups[0].levels));
      }
    } catch (err) {
      if (reqId !== sonolusReqIdRef.current) return;
      setListError(getErrMsg(err, '搜尋世界企劃曲庫失敗'));
    } finally {
      if (reqId === sonolusReqIdRef.current) {
        setLoadingList(false);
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

  useEffect(() => {
    if (activeTab === 'library') {
      setLibraryPage(0);
      if (engine === 'osu') {
        void fetchOsuLibrary(query, osuStatus, 0);
      } else {
        void fetchSonolusLibrary(query, sonolusServer, 0);
      }
    } else if (activeTab === 'community') {
      void loadCommunity();
    }
  }, [engine, osuStatus, sonolusServer, activeTab]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLibraryPage(0);
    if (engine === 'osu') {
      void fetchOsuLibrary(query, osuStatus, 0);
    } else {
      void fetchSonolusLibrary(query, sonolusServer, 0);
    }
  };

  const handlePageChange = (nextPage: number) => {
    if (loadingList) return;
    const targetPage = Math.max(0, nextPage);
    setLibraryPage(targetPage);
    if (engine === 'osu') {
      void fetchOsuLibrary(query, osuStatus, targetPage);
    } else {
      void fetchSonolusLibrary(query, sonolusServer, targetPage);
    }
    songListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectOsuSet = async (set: OsuBeatmapSet, openDrawer = true) => {
    selectingOsuIdRef.current = set.id;
    setSelectedOsuSet(set);
    setLaunchError('');
    setUnpackedDiffs([]);
    setSelectedUnpackedIdx(0);
    if (openDrawer && !isWideLayout()) setMobileDetailOpen(true);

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
      const diffs: OsuUnpackedDiff[] = allDiffs.filter((d) => d.mode === 0);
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

  const handleSelectSonolusGroup = (group: SonolusSongGroup) => {
    setSelectedSonolusGroup(group);
    setSelectedSonolusDiffIdx(pickPreferredDiffIdx(group.levels));
    setLaunchError('');
    if (!isWideLayout()) setMobileDetailOpen(true);
  };

  const startOsuPlay = async () => {
    if (!selectedOsuSet) return;
    const targetDiff = unpackedDiffs[selectedUnpackedIdx];
    if (!targetDiff) {
      setLaunchError('請先等待譜面難度載入完成');
      return;
    }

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

      const parsed = parseOsuBeatmap(osuText);
      const audioBuffer = await rhythmAudio.decodeAudio(audioArrayBuf!);

      setMobileDetailOpen(false);
      launchPlaySession({
        kind: 'osu',
        beatmap: parsed,
        audioBuffer,
        coverUrl: bgUrl,
      });
    } catch (err) {
      setLaunchError(getErrMsg(err, '啟動 osu! 譜面失敗'));
    } finally {
      setLaunching(false);
    }
  };

  const startSonolusPlay = async () => {
    if (!selectedSonolus) return;
    try {
      stopPreview();
      rhythmAudio.ensureContext();
      setLaunching(true);
      setLaunchError('');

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
          '此 Untitled 社群譜面檔案因第三方 CDN 跨網域限制（CORS），需先於「皮膚與設定」填入後端網址才可載入（建議直接使用「Sekai.best 官方譜面庫」或「osu! 網路曲庫」）'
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
              '此 Untitled 社群譜面檔案需於「皮膚與設定」填入後端網址才可載入；請切換「Sekai.best 官方譜面庫」或「osu! 網路曲庫」遊玩'
            );
          }
          throw err;
        }
      }

      if (!audioRes.ok) throw new Error(`無法載入歌曲音訊（HTTP ${audioRes.status}）`);

      const audioArrayBuf = await audioRes.arrayBuffer();
      const audioBuffer = await rhythmAudio.decodeAudio(audioArrayBuf);

      setMobileDetailOpen(false);
      launchPlaySession({
        kind: 'sekai',
        chart: parsed,
        audioBuffer,
        title: selectedSonolus.title,
        artist: selectedSonolus.artists,
        difficulty: `${selectedSonolus.difficultyTag} Lv.${selectedSonolus.rating}`,
        coverUrl: selectedSonolus.coverUrl,
      });
    } catch (err) {
      setLaunchError(getErrMsg(err, '啟動譜面失敗'));
    } finally {
      setLaunching(false);
    }
  };

  const openEditorFromOsu = async () => {
    if (!selectedOsuSet) return;
    const targetDiff = unpackedDiffs[selectedUnpackedIdx];
    if (!targetDiff) {
      setLaunchError('請先等待歌曲音訊解析完成');
      return;
    }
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

      setMobileDetailOpen(false);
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
      setLaunchError(getErrMsg(err, '開啟製譜器失敗'));
    } finally {
      setLaunchingEditor(false);
    }
  };

  const openEditorFromSonolus = async () => {
    if (!selectedSonolus) return;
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

      setMobileDetailOpen(false);
      setEditorSession({
        song: {
          title: selectedSonolus.title,
          artist: selectedSonolus.artists,
          bpm: 135,
          coverUrl: selectedSonolus.coverUrl,
          audioSourceType: 'sonolus_bgm',
          audioSourceUrl: selectedSonolus.bgmUrl,
        },
        audioBuffer,
        initialEngine: 'sekai',
      });
    } catch (err) {
      setLaunchError(getErrMsg(err, '開啟製譜器失敗'));
    } finally {
      setLaunchingEditor(false);
    }
  };

  const playCommunityChart = async (chartDoc: CommunityChartDoc) => {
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

      void incrementCommunityPlayCount(chartDoc);

      if (chartDoc.engine === 'sekai') {
        const parsed: ParsedSekaiChart = {
          bgmOffsetMs: 0,
          bpm: chartDoc.bpm || 120,
          durationMs: chartDoc.durationMs,
          notes: chartDoc.notes.map((n) => ({
            id: n.id,
            timeMs: n.timeMs,
            beat: (n.timeMs / 60000) * (chartDoc.bpm || 120),
            lane: n.lane,
            size: n.size,
            kind: n.kind,
            critical: n.kind === 'critical_tap' || n.kind === 'critical_flick',
            flickDirection: n.flickDirection ?? 0,
          })),
          connectors: (chartDoc.connectors || []).map((c) => ({
            ...c,
            ease: 'linear',
          })),
          simLines: [],
        };

        launchPlaySession({
          kind: 'sekai',
          chart: parsed,
          audioBuffer,
          title: chartDoc.title,
          artist: `${chartDoc.artist} · 製譜：${chartDoc.authorName}`,
          difficulty: `${chartDoc.difficultyLabel} Lv.${chartDoc.rating}`,
          coverUrl: chartDoc.coverUrl,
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
        });
      }
    } catch (err) {
      setCommunityError(err instanceof Error ? err.message : String(err));
    } finally {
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
      setSkinShopNotice({ type: 'ok', text: `已套用造型「${skin.name}」` });
      return;
    }
    if (wallet.coins < skin.price) {
      setSkinShopNotice({
        type: 'err',
        text: `金幣不足！還差 ${skin.price - wallet.coins} 金幣（多玩幾首歌曲即可賺取金幣）`,
      });
      return;
    }
    const nextWallet: SkinWallet = {
      coins: wallet.coins - skin.price,
      ownedSkinIds: Array.from(new Set([...wallet.ownedSkinIds, skin.id])),
    };
    persistWalletEverywhere(nextWallet);
    setMods((m) => ({ ...m, skinId: skin.id }));
    setSkinShopNotice({ type: 'ok', text: `購買成功！已解鎖並裝備「${skin.name}」` });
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
    if (!user) {
      const signedIn = await signInWithGoogleSafe(auth, googleProvider);
      if (!signedIn) {
        throw new Error('已儲存在本機「我的皮膚」（如需公開上架至商店請完成 Google 登入）');
      }
    }
    const published = await publishCommunitySkin(skin);
    handleSaveLocalSkin(published);
    setCommunitySkins((prev) => [published, ...prev.filter((s) => s.id !== published.id)]);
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
    setActiveSession(null);
    if (returnToEditor) return; // Return cleanly back to editor after playtest

    const coinsEarned = calculateCoinsEarned(result);
    const enrichedResult: PlayResult = { ...result, coinsEarned };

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
    setLastResult(null);
    if (lastLaunchedSessionRef.current) {
      setActiveSession({ ...lastLaunchedSessionRef.current });
      return;
    }
    if (engine === 'osu' && selectedOsuSet) {
      void startOsuPlay();
    } else if (engine === 'sekai' && selectedSonolus) {
      void startSonolusPlay();
    }
  };

  // 1. Active Gameplay Canvas
  if (activeSession?.kind === 'osu') {
    return (
      <OsuCanvas
        beatmap={activeSession.beatmap}
        audioBuffer={activeSession.audioBuffer}
        coverUrl={activeSession.coverUrl}
        mods={mods}
        onUpdateAudioOffset={(nextOffset) =>
          setMods((m) => ({ ...m, audioOffsetMs: nextOffset }))
        }
        onFinish={handleGameFinish}
        onExit={() => setActiveSession(null)}
      />
    );
  }

  if (activeSession?.kind === 'sekai') {
    return (
      <SekaiCanvas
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
        onExit={() => setActiveSession(null)}
      />
    );
  }

  // 2. Active Play-to-Chart Editor
  if (editorSession) {
    return (
      <ChartEditor
        song={editorSession.song}
        audioBuffer={editorSession.audioBuffer}
        initialEngine={editorSession.initialEngine}
        mods={mods}
        user={user}
        onPlayTestSekai={(chart, title, artist, diff) => {
          setActiveSession({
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
          setActiveSession({
            kind: 'osu',
            beatmap,
            audioBuffer: editorSession.audioBuffer,
            coverUrl: editorSession.song.coverUrl,
            returnToEditor: true,
          });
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

  const isSekaiTheme = engine === 'sekai' || activeTab === 'community';
  const accentBtn = isSekaiTheme
    ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
    : 'bg-pink-500 hover:bg-pink-400 text-white';

  return (
    <div className="min-h-[100dvh] bg-[#090B10] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-white/10 bg-[#0D1018]/90 backdrop-blur-md px-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 compact-landscape:h-11 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          <div className="flex items-center gap-2 shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}icon.png`}
              alt="Osega"
              className="w-8 h-8 compact-landscape:w-7 compact-landscape:h-7 rounded-lg shadow-sm border border-white/15 object-cover"
            />
            <span className="font-display text-lg compact-landscape:text-base font-extrabold tracking-tight text-white whitespace-nowrap">
              Osega
            </span>
          </div>

          <nav className="hidden wide:flex flex-1 min-w-0 justify-start lg:justify-center items-center gap-3 lg:gap-6 text-xs lg:text-sm font-medium overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setEngine('sekai');
                setActiveTab('library');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'library' && engine === 'sekai'
                  ? 'text-teal-400 border-b-2 border-teal-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              世界企劃 SEKAI
            </button>
            <button
              type="button"
              onClick={() => {
                setEngine('osu');
                setActiveTab('library');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'library' && engine === 'osu'
                  ? 'text-pink-400 border-b-2 border-pink-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              osu! 網路曲庫
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('community')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'community'
                  ? 'text-teal-300 border-b-2 border-teal-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              社群自製譜面
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history'
                  ? 'text-white border-b-2 border-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              遊玩紀錄
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'settings'
                  ? 'text-white border-b-2 border-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              皮膚與設定
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 hover:bg-amber-500/25 text-xs font-mono-num font-bold text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="前往皮膚商店與工坊"
            >
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span>{wallet.coins}</span>
            </button>
            <PWAInstallButton />
            {authReady && (
              <button
                type="button"
                onClick={() => {
                  if (user) {
                    void signOut(auth).catch(() => {});
                  } else {
                    void signInWithGoogleSafe(auth, googleProvider).catch((err) => {
                      setSkinShopNotice({
                        type: 'err',
                        text: err instanceof Error ? err.message : String(err),
                      });
                    });
                  }
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {user ? (
                  <>
                    <LogOut className="w-3.5 h-3.5 text-slate-400" />
                    <span className="max-w-[84px] truncate">{user.displayName || '已登入'}</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-3.5 h-3.5 text-teal-400" />
                    <span>登入</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              匯入譜面
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 px-safe pt-4 compact-landscape:pt-2.5 pb-24 wide:pb-4 lg:pb-8">
        {/* === COMMUNITY CHARTS TAB === */}
        {activeTab === 'community' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">社群自製譜面廣場</h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  遊玩玩家自製上傳的世界企劃與 osu! 譜面，或從曲庫選歌即時打擊製譜
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadCommunity()}
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingCommunity ? 'animate-spin' : ''}`} />
                  重新整理
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="h-10 px-4 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  選歌製作新譜面
                </button>
              </div>
            </div>

            {communityError && (
              <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-xs text-rose-300">
                {communityError}
              </div>
            )}

            {loadingCommunity ? (
              <div className="bg-[#111521] border border-white/10 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-teal-400" />
                <span className="text-sm">正在載入社群譜面...</span>
              </div>
            ) : communityCharts.length === 0 ? (
              <div className="bg-[#111521] border border-white/10 rounded-2xl p-12 text-center space-y-3">
                <Globe2 className="w-8 h-8 mx-auto text-teal-400" />
                <div className="text-sm font-medium text-white">目前還沒有社群上傳譜面</div>
                <p className="text-xs text-slate-400">
                  到「SEKAI」或「osu!」曲庫選一首喜歡的歌，點選「製作自製譜面」就能成為第一位創作者！
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {communityCharts.map((c) => {
                  const isLiked = likedIds.has(c.chartId);
                  const isOwn = user?.uid === c.authorId;
                  return (
                    <div
                      key={c.chartId}
                      className="bg-[#111521] border border-white/10 rounded-2xl p-3.5 flex flex-col gap-3"
                    >
                      <div className="flex items-center gap-3.5">
                        <CoverImage
                          src={c.coverUrl}
                          alt={c.title}
                          proxy={c.engine === 'sekai'}
                          className="w-16 h-16 rounded-xl object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-sm text-white truncate">{c.title}</h3>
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

                      <div className="flex items-center gap-2 pt-1 border-t border-white/5">
                        <button
                          type="button"
                          disabled={launching}
                          onClick={() => void playCommunityChart(c)}
                          className={`flex-1 h-10 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors ${
                            c.engine === 'sekai'
                              ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                              : 'bg-pink-500 hover:bg-pink-400 text-white'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          開始遊玩
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleLike(c)}
                          className={`min-h-[40px] px-3 rounded-xl border text-xs font-mono-num flex items-center gap-1.5 transition-colors ${
                            isLiked
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                          {c.likesCount}
                        </button>
                        {isOwn && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteOwnChart(c.chartId)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition-colors"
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
            )}
          </section>
        )}

        {/* === HISTORY TAB === */}
        {activeTab === 'history' && (
          <section className="max-w-3xl mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-2xl font-bold text-white">遊玩成績紀錄</h1>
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
              <div className="bg-[#111521] border border-white/10 rounded-2xl p-10 text-center text-slate-400">
                <Trophy className="w-8 h-8 mx-auto mb-3 text-slate-500" />
                <p className="text-sm">尚未有遊玩紀錄，挑選一首曲目開始吧</p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 bg-[#111521] border border-white/10 rounded-2xl overflow-hidden">
                {history.map((item) => (
                  <div key={item.id} className="p-4 flex items-center gap-4">
                    <CoverImage
                      src={item.coverUrl}
                      alt={item.title}
                      proxy={item.engine === 'sekai'}
                      className="w-12 h-12 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white truncate">{item.title}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {item.engine === 'sekai' ? 'SEKAI' : 'osu!'} · {item.difficulty} ·{' '}
                        {new Date(item.playedAt).toLocaleDateString()}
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
          <section className="max-w-3xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-bold text-white">皮膚商店、工坊與設定</h1>
              <div className="flex items-center gap-2">
                <div className="h-10 px-3.5 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center gap-2">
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
                  className="h-10 px-4 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Palette className="w-4 h-4" />
                  開啟皮膚工坊
                </button>
              </div>
            </div>

            {skinShopNotice && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs flex items-center justify-between ${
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

            {/* Theme Skin Shop */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-amber-400" />
                    主題皮膚商店 & 玩家工坊市集
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    打完任意曲目即可賺取金幣購買主題皮膚，也能在皮膚工坊親手繪製或匯入圖片上架！
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/10 rounded-xl">
                  {(
                    [
                      ['all', '全部造型'],
                      ['owned', '已擁有'],
                      ['community', '玩家市集'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSkinFilter(id)}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        skinFilter === id
                          ? 'bg-white/15 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Built-in Theme Skins */}
              {skinFilter !== 'community' && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-400">官方主題系列皮膚</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {NOTE_SKINS.filter((sk) =>
                      skinFilter === 'owned' ? isSkinOwned(sk) : true
                    ).map((sk) => {
                      const owned = isSkinOwned(sk);
                      const selected = mods.skinId === sk.id;
                      return (
                        <div
                          key={sk.id}
                          className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                            selected
                              ? 'bg-teal-500/15 border-teal-400 text-white'
                              : 'bg-white/[0.03] border-white/10 text-slate-300'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold flex items-center gap-1.5">
                                {sk.themeStyle === 'christmas' && (
                                  <Snowflake className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                )}
                                {sk.themeStyle === 'sakura' && (
                                  <Sparkles className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                                )}
                                {sk.name}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <span
                                  className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                  style={{ backgroundColor: sk.sekai.tapFill }}
                                />
                                <span
                                  className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                  style={{ backgroundColor: sk.sekai.critFill }}
                                />
                                <span
                                  className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                  style={{ backgroundColor: sk.sekai.flickFill }}
                                />
                                <span
                                  className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                  style={{ backgroundColor: sk.sekai.slideFill }}
                                />
                              </div>
                            </div>
                            <div className="text-xs text-slate-400 leading-relaxed">
                              {sk.description}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                            <span className="text-xs font-mono-num text-amber-300">
                              {sk.price === 0
                                ? '免費初始皮膚'
                                : owned
                                  ? '已購買擁有'
                                  : `${sk.price} 金幣`}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleBuyOrEquipSkin(sk, false)}
                              className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                selected
                                  ? 'bg-teal-500 text-slate-950'
                                  : owned
                                    ? 'bg-white/10 hover:bg-white/20 text-white'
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
                                '套用皮膚'
                              ) : (
                                <>
                                  <Lock className="w-3.5 h-3.5" />
                                  購買解鎖
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Player Created & Community Skin Shop */}
              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-400">
                    玩家自繪工坊 / 社群皮膚商店
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadCommunitySkins()}
                    className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 flex items-center gap-1 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${loadingCommunitySkins ? 'animate-spin' : ''}`}
                    />
                    重新整理商店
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
                  const list = Array.from(merged.values()).filter(({ skin, isCommunity }) => {
                    if (skinFilter === 'owned') return isSkinOwned(skin);
                    if (skinFilter === 'community') return isCommunity;
                    return true;
                  });

                  if (list.length === 0) {
                    return (
                      <div className="rounded-xl bg-white/[0.02] border border-dashed border-white/10 p-6 text-center space-y-2">
                        <div className="text-xs text-slate-400">
                          目前尚未建立或載入玩家自製皮膚
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSkin(null);
                            setWorkshopOpen(true);
                          }}
                          className="h-9 px-3.5 rounded-lg bg-teal-500/20 border border-teal-400/40 text-teal-200 text-xs font-semibold hover:bg-teal-500/30"
                        >
                          立即前往皮膚工坊手繪一套！
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {list.map(({ skin, isCommunity }) => {
                        const owned = isSkinOwned(skin);
                        const selected = mods.skinId === skin.id;
                        const isAuthor =
                          !isCommunity || (user && skin.authorId === user.uid);
                        return (
                          <div
                            key={skin.id}
                            className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 ${
                              selected
                                ? 'bg-teal-500/15 border-teal-400 text-white'
                                : 'bg-white/[0.03] border-white/10 text-slate-300'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold truncate">{skin.name}</div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    作者 {skin.authorName || '匿名創作者'} ·{' '}
                                    {skin.bgMode === 'custom' ? '自訂背景' : '跟隨歌曲封面'}
                                    {isCommunity && typeof skin.purchasesCount === 'number'
                                      ? ` · ${skin.purchasesCount} 人擁有`
                                      : ''}
                                  </div>
                                </div>
                                <span className="text-xs font-mono-num font-bold text-amber-300 shrink-0">
                                  {skin.price === 0 ? '免費' : `${skin.price} 金幣`}
                                </span>
                              </div>

                              {/* Miniature custom asset strip */}
                              <div className="flex items-center gap-1.5 bg-[#090B10]/70 rounded-lg p-1.5 border border-white/5">
                                {(['tap', 'critical', 'flick', 'slide'] as const).map((partKey) => {
                                  const src = skin.assets[partKey];
                                  return src ? (
                                    <img
                                      key={partKey}
                                      src={src}
                                      alt={partKey}
                                      className="h-5 w-10 object-contain"
                                    />
                                  ) : (
                                    <span
                                      key={partKey}
                                      className="h-3 w-8 rounded-sm opacity-75"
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
                                {skin.bgMode === 'custom' && skin.assets.background && (
                                  <span className="ml-auto text-[10px] text-pink-300 flex items-center gap-0.5">
                                    <ImageIcon className="w-3 h-3" />
                                    含背景
                                  </span>
                                )}
                              </div>

                              {skin.description && (
                                <div className="text-xs text-slate-400 line-clamp-2">
                                  {skin.description}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 pt-2 border-t border-white/5">
                              <button
                                type="button"
                                onClick={() => handleBuyOrEquipSkin(skin, isCommunity)}
                                className={`flex-1 h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                  selected
                                    ? 'bg-teal-500 text-slate-950'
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
                                  '套用皮膚'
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
                                    className="h-9 w-9 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-300"
                                    title="編輯自製皮膚"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteSkin(skin, isCommunity)}
                                    className="h-9 w-9 rounded-lg bg-white/5 hover:bg-rose-500/20 flex items-center justify-center text-slate-400 hover:text-rose-300"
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
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="text-sm font-semibold text-white">打擊粒子特效 (Hit Effect)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {HIT_EFFECTS.map((ef) => {
                  const selected = mods.hitEffectId === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => setMods((m) => ({ ...m, hitEffectId: ef.id }))}
                      className={`text-left p-3.5 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-pink-500/15 border-pink-400 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-sm font-semibold">{ef.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{ef.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sound Packs */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="text-sm font-semibold text-white">打擊音效組 (Hitsound Pack)</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-white/15 border-white/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-sm font-semibold">{sp.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{sp.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gameplay Toggles & Sliders */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-5 space-y-4">
              <SettingToggle
                label="自動演示 (Autoplay)"
                desc="系統自動精準打擊所有音符，適合欣賞譜面或試聽"
                checked={mods.autoPlay}
                onChange={(v) => setMods((m) => ({ ...m, autoPlay: v }))}
              />
              <SettingToggle
                label="不死模式 (No Fail)"
                desc="血量歸零也不會中斷遊戲，安心練習高難度譜面"
                checked={mods.noFail}
                onChange={(v) => setMods((m) => ({ ...m, noFail: v }))}
              />
              <SettingToggle
                label="世界企劃鏡像譜面 (Mirror)"
                desc="將 SEKAI 軌道左右反轉"
                checked={mods.mirror}
                onChange={(v) => setMods((m) => ({ ...m, mirror: v }))}
              />

              <div className="pt-2 border-t border-white/10 space-y-3">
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
                      className={`h-11 rounded-xl text-xs font-mono-num font-semibold transition-colors ${
                        mods.speedMultiplier === spd
                          ? accentBtn
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-200 font-medium">SEKAI 下落流速</span>
                  <span className="font-mono-num text-teal-400">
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
                  className="w-full accent-teal-400"
                />
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-200 font-medium">音訊延遲校正 (Offset)</span>
                  <span className="font-mono-num text-slate-300">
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
                  className="w-full accent-pink-500"
                />
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-200 font-medium">背景暗化程度</span>
                  <span className="font-mono-num text-slate-300">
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
                  className="w-full accent-pink-500"
                />
              </div>

              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="text-sm font-medium text-white">代理後端網址</div>
                <p className="text-xs text-slate-400">
                  靜態網頁環境（如 GitHub Pages）預設連線至 {DEFAULT_BACKEND_URL}；如需改用自架伺服器可在此修改並儲存。
                </p>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={apiInputDraft}
                    onChange={(e) => setApiInputDraft(e.target.value)}
                    placeholder={DEFAULT_BACKEND_URL}
                    className="flex-1 h-10 px-3 rounded-xl bg-[#090B10] border border-white/10 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-teal-400/50"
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
                    }}
                    className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap"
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
                    }}
                    className="h-10 px-3 rounded-xl bg-white/5 hover:bg-white/15 text-xs font-medium text-slate-300 whitespace-nowrap"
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
          <div className="grid grid-cols-1 wide:grid-cols-[minmax(260px,44%)_1fr] lg:grid-cols-[440px_1fr] gap-4 lg:gap-6 items-start">
            {/* Left Column: Search & Song List */}
            <section className="space-y-3 lg:space-y-4">
              {/* Mobile Portrait Engine Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#111521] border border-white/10 rounded-xl wide:hidden">
                <button
                  type="button"
                  onClick={() => setEngine('sekai')}
                  className={`h-11 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                    engine === 'sekai'
                      ? 'bg-teal-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  世界企劃 (Sonolus)
                </button>
                <button
                  type="button"
                  onClick={() => setEngine('osu')}
                  className={`h-11 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                    engine === 'osu'
                      ? 'bg-pink-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  osu! 譜面庫
                </button>
              </div>

              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      engine === 'osu'
                        ? '搜尋全網 osu! 歌曲、繪師或譜師...'
                        : '搜尋世界企劃 SEKAI / Vocaloid 歌曲...'
                    }
                    className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#111521] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setLibraryPage(0);
                        if (engine === 'osu') {
                          void fetchOsuLibrary('', osuStatus, 0);
                        } else {
                          void fetchSonolusLibrary('', sonolusServer, 0);
                        }
                      }}
                      aria-label="清除搜尋"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className={`h-11 px-4 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${accentBtn}`}
                >
                  搜尋
                </button>
              </form>

              {engine === 'osu' ? (
                <div className="flex items-center gap-1 p-1 bg-[#111521] border border-white/10 rounded-xl">
                  {(
                    [
                      ['ranked', 'Ranked 正式譜面'],
                      ['loved', 'Loved 精選'],
                      ['all', '全部網路譜面'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOsuStatus(val)}
                      className={`flex-1 h-9 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        osuStatus === val
                          ? 'bg-white/10 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1 p-1 bg-[#111521] border border-white/10 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSonolusServer('sekai')}
                    className={`flex-1 h-9 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      sonolusServer === 'sekai'
                        ? 'bg-white/10 text-teal-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sekai.best 官方譜面庫
                  </button>
                  <button
                    type="button"
                    onClick={() => setSonolusServer('untitled')}
                    className={`flex-1 h-9 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      sonolusServer === 'untitled'
                        ? 'bg-white/10 text-teal-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Untitled 社群創作譜面
                  </button>
                </div>
              )}

              {engine === 'sekai' &&
                sonolusServer === 'untitled' &&
                isStaticHost &&
                !customApiBase &&
                !ENV_API_BASE && (
                  <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 text-xs text-amber-200 leading-relaxed">
                    GitHub Pages 為純靜態空間，Untitled CDN 擋跨網域請求；遊玩「Sekai.best 官方譜面庫」或「osu! 網路曲庫」可直接開打，或於「皮膚與設定」填入後端網址即可解鎖 Untitled。
                  </div>
                )}

              {listError && (
                <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-xs text-rose-300">
                  {listError}
                </div>
              )}

              {loadingList ? (
                <div className="bg-[#111521] border border-white/10 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-sm">正在連線網路曲庫...</span>
                </div>
              ) : engine === 'osu' ? (
                <div
                  ref={songListRef}
                  className="space-y-2.5 wide:max-h-[calc(100dvh-10.5rem)] wide:overflow-y-auto wide:pr-1 lg:max-h-[calc(100vh-295px)]"
                >
                  {osuItems.map((set) => {
                    const active = selectedOsuSet?.id === set.id;
                    const minStar = set.beatmaps[0]?.stars ?? 0;
                    const maxStar = set.beatmaps[set.beatmaps.length - 1]?.stars ?? 0;
                    return (
                      <div
                        key={set.id}
                        onClick={() => void handleSelectOsuSet(set, true)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSelectOsuSet(set, true);
                        }}
                        className={`group rounded-2xl p-3 border transition-colors cursor-pointer flex items-center gap-3.5 ${
                          active
                            ? 'bg-pink-500/12 border-pink-400/50'
                            : 'bg-[#111521] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <CoverImage
                          src={set.coverUrl}
                          alt={set.title}
                          className="w-16 h-16 rounded-xl object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-sm text-white truncate">
                            {set.title}
                          </h3>
                          <p className="text-xs text-slate-400 truncate mt-0.5">{set.artist}</p>
                          <div className="text-xs text-slate-400 font-mono-num mt-1 truncate">
                            {Math.round(set.bpm)} BPM · ★{minStar.toFixed(1)}–{maxStar.toFixed(1)} ·{' '}
                            {set.beatmaps.length} 難度
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePreview(set.previewUrl);
                          }}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 shrink-0"
                          aria-label="試聽歌曲"
                        >
                          {previewingUrl === set.previewUrl ? (
                            <Square className="w-4 h-4 fill-current text-pink-400" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                  {osuItems.length === 0 && !listError && (
                    <div className="text-center py-12 text-sm text-slate-400">
                      找不到符合條件的 osu! 譜面
                    </div>
                  )}
                </div>
              ) : (
                <div
                  ref={songListRef}
                  className="space-y-2.5 wide:max-h-[calc(100dvh-10.5rem)] wide:overflow-y-auto wide:pr-1 lg:max-h-[calc(100vh-295px)]"
                >
                  {sonolusGroups.map((group) => {
                    const active = selectedSonolusGroup?.groupKey === group.groupKey;
                    const minLv = Math.min(...group.levels.map((l) => l.rating || 0));
                    const maxLv = Math.max(...group.levels.map((l) => l.rating || 0));
                    return (
                      <div
                        key={group.groupKey}
                        onClick={() => handleSelectSonolusGroup(group)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSelectSonolusGroup(group);
                        }}
                        className={`group rounded-2xl p-3 border transition-colors cursor-pointer flex items-center gap-3.5 ${
                          active
                            ? 'bg-teal-500/12 border-teal-400/50'
                            : 'bg-[#111521] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <CoverImage
                          src={group.coverUrl}
                          alt={group.title}
                          proxy={(!isStaticHost || Boolean(customApiBase || ENV_API_BASE)) && !group.coverUrl.includes('storage.sekai.best')}
                          className="w-16 h-16 rounded-xl object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-sm text-white truncate">
                            {group.title}
                          </h3>
                          <p className="text-xs text-slate-400 truncate mt-0.5">{group.artists}</p>
                          <div className="text-xs text-teal-300/90 font-mono-num mt-1 truncate">
                            {group.levels.length > 1
                              ? `Lv.${minLv}–${maxLv} · ${group.levels.length} 難度 (${group.levels
                                  .map((l) => l.difficultyTag.slice(0, 3))
                                  .join('/')})`
                              : `${group.levels[0].difficultyTag} · Lv.${group.levels[0].rating} · ${group.author || 'Sonolus'}`}
                          </div>
                        </div>
                        {group.bgmUrl ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePreview(group.bgmUrl);
                            }}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 shrink-0"
                            aria-label="試聽歌曲"
                          >
                            {previewingUrl === group.bgmUrl ? (
                              <Square className="w-4 h-4 fill-current text-teal-400" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                  {sonolusGroups.length === 0 && !listError && (
                    <div className="text-center py-12 text-sm text-slate-400">
                      找不到符合條件的世界企劃譜面
                    </div>
                  )}
                </div>
              )}

              {!loadingList &&
                (libraryPage > 0 ||
                  (engine === 'osu' ? osuHasMore : sonolusPageCount > 1)) && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={libraryPage <= 0 || loadingList}
                      onClick={() => handlePageChange(libraryPage - 1)}
                      className="h-11 px-4 rounded-xl bg-[#111521] border border-white/10 hover:border-white/25 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      上一頁
                    </button>
                    <span className="text-xs text-slate-400 font-mono-num whitespace-nowrap">
                      {engine === 'sekai' && sonolusPageCount > 0
                        ? `第 ${libraryPage + 1} / ${sonolusPageCount} 頁`
                        : `第 ${libraryPage + 1} 頁`}
                    </span>
                    <button
                      type="button"
                      disabled={
                        loadingList ||
                        (engine === 'osu'
                          ? !osuHasMore
                          : libraryPage + 1 >= sonolusPageCount)
                      }
                      onClick={() => handlePageChange(libraryPage + 1)}
                      className="h-11 px-4 rounded-xl bg-[#111521] border border-white/10 hover:border-white/25 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      下一頁
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
            </section>

            {/* Right Column: Desktop & Phone-Landscape Detail & Launch Panel */}
            <aside className="hidden wide:block sticky top-3 lg:top-6 wide:max-h-[calc(100dvh-3.75rem)] wide:overflow-y-auto">
              <DetailPanel
                engine={engine}
                selectedOsuSet={selectedOsuSet}
                unpackedDiffs={unpackedDiffs}
                selectedUnpackedIdx={selectedUnpackedIdx}
                onSelectDiffIdx={setSelectedUnpackedIdx}
                unpackingSet={unpackingSet}
                selectedSonolusGroup={selectedSonolusGroup}
                selectedSonolusDiffIdx={selectedSonolusDiffIdx}
                onSelectSonolusDiffIdx={setSelectedSonolusDiffIdx}
                ownedSkins={ownedSkinsList}
                mods={mods}
                onUpdateMods={setMods}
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

      {/* Mobile Portrait Bottom Sheet for Song Details */}
      {mobileDetailOpen && activeTab === 'library' && (
        <div className="fixed inset-0 z-40 wide:hidden bg-black/70 backdrop-blur-sm flex items-end justify-center">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-[#111521] border-t border-white/15 rounded-t-3xl p-4 pb-safe px-safe">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-1 bg-white/20 rounded-full mx-auto" />
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
                aria-label="收合"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <DetailPanel
              engine={engine}
              selectedOsuSet={selectedOsuSet}
              unpackedDiffs={unpackedDiffs}
              selectedUnpackedIdx={selectedUnpackedIdx}
              onSelectDiffIdx={setSelectedUnpackedIdx}
              unpackingSet={unpackingSet}
              selectedSonolusGroup={selectedSonolusGroup}
              selectedSonolusDiffIdx={selectedSonolusDiffIdx}
              onSelectSonolusDiffIdx={setSelectedSonolusDiffIdx}
              ownedSkins={ownedSkinsList}
              mods={mods}
              onUpdateMods={setMods}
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
          </div>
        </div>
      )}

      {/* Mobile Portrait Fixed Bottom Thumb Navigation Bar (5 Tabs) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 wide:hidden bg-[#0D1018]/95 backdrop-blur-md border-t border-white/10 pb-[env(safe-area-inset-bottom)] px-safe">
        <div className="grid grid-cols-5 h-14 items-center">
          <button
            type="button"
            onClick={() => {
              setEngine('sekai');
              setActiveTab('library');
            }}
            className={`flex flex-col items-center justify-center h-full ${
              activeTab === 'library' && engine === 'sekai' ? 'text-teal-400' : 'text-slate-400'
            }`}
          >
            <Music className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">SEKAI</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEngine('osu');
              setActiveTab('library');
            }}
            className={`flex flex-col items-center justify-center h-full ${
              activeTab === 'library' && engine === 'osu' ? 'text-pink-400' : 'text-slate-400'
            }`}
          >
            <Disc3 className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">osu!</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('community')}
            className={`flex flex-col items-center justify-center h-full ${
              activeTab === 'community' ? 'text-teal-300' : 'text-slate-400'
            }`}
          >
            <Globe2 className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">社群譜</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex flex-col items-center justify-center h-full ${
              activeTab === 'history' ? 'text-white' : 'text-slate-400'
            }`}
          >
            <Trophy className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">紀錄</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center justify-center h-full ${
              activeTab === 'settings' ? 'text-white' : 'text-slate-400'
            }`}
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">皮膚</span>
          </button>
        </div>
      </nav>

      {/* Results Overlay */}
      {lastResult && (
        <ResultScreen
          result={lastResult}
          onRetry={handleRetryFromResult}
          onBack={() => setLastResult(null)}
        />
      )}

      {/* Local Import Modal */}
      {showImport && (
        <LocalImportModal
          onClose={() => setShowImport(false)}
          onPlayOsu={(beatmap, audioBuffer, coverUrl) => {
            setShowImport(false);
            launchPlaySession({ kind: 'osu', beatmap, audioBuffer, coverUrl });
          }}
          onPlaySekai={(chart, audioBuffer, title, artist, difficulty) => {
            setShowImport(false);
            launchPlaySession({
              kind: 'sekai',
              chart,
              audioBuffer,
              title,
              artist,
              difficulty,
              coverUrl: '',
            });
          }}
        />
      )}

      {/* MS-Paint Skin Workshop Modal */}
      {workshopOpen && (
        <SkinWorkshop
          initialSkin={editingSkin}
          user={user}
          onSignIn={async () => {
            await signInWithGoogleSafe(auth, googleProvider);
          }}
          onSaveLocal={handleSaveLocalSkin}
          onPublishShop={handlePublishShopSkin}
          onClose={() => {
            setWorkshopOpen(false);
            setEditingSkin(null);
          }}
        />
      )}
    </div>
  );
}

interface DetailPanelProps {
  engine: LibraryEngine;
  selectedOsuSet: OsuBeatmapSet | null;
  unpackedDiffs: OsuUnpackedDiff[];
  selectedUnpackedIdx: number;
  onSelectDiffIdx: (idx: number) => void;
  unpackingSet: boolean;
  selectedSonolusGroup: SonolusSongGroup | null;
  selectedSonolusDiffIdx: number;
  onSelectSonolusDiffIdx: (idx: number) => void;
  ownedSkins: NoteSkinConfig[];
  mods: GameMods;
  onUpdateMods: React.Dispatch<React.SetStateAction<GameMods>>;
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
  selectedOsuSet,
  unpackedDiffs,
  selectedUnpackedIdx,
  onSelectDiffIdx,
  unpackingSet,
  selectedSonolusGroup,
  selectedSonolusDiffIdx,
  onSelectSonolusDiffIdx,
  ownedSkins,
  mods,
  onUpdateMods,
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
  const cycleOwnedSkin = () => {
    const pool = ownedSkins.length > 0 ? ownedSkins : NOTE_SKINS.slice(0, 3);
    const idx = pool.findIndex((s) => s.id === mods.skinId);
    const next = pool[(idx + 1) % pool.length];
    onUpdateMods((m) => ({ ...m, skinId: next.id }));
  };

  if (engine === 'osu') {
    if (!selectedOsuSet) {
      return (
        <div className="bg-[#111521] border border-white/10 rounded-3xl overflow-hidden">
          <img src={STAGE_BG} alt="Rhythm Stage" className="w-full h-56 object-cover opacity-50" />
          <div className="p-6 text-center text-sm text-slate-400">
            從左側曲庫點選任一 osu! 譜面即可展開難度、開打或製譜
          </div>
        </div>
      );
    }

    const activeDiff = unpackedDiffs[selectedUnpackedIdx];

    return (
      <div className="bg-[#111521] border border-white/10 rounded-3xl overflow-hidden space-y-5 compact-landscape:space-y-3">
        <div className="relative h-48 compact-landscape:h-28 overflow-hidden">
          <CoverImage
            src={selectedOsuSet.coverUrl}
            alt={selectedOsuSet.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111521] via-[#111521]/55 to-transparent" />
          <div className="absolute bottom-4 compact-landscape:bottom-2.5 left-5 compact-landscape:left-4 right-5 compact-landscape:right-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-pink-300 font-medium">
                osu! Standard · {selectedOsuSet.creator}
              </div>
              <h2 className="font-display text-xl sm:text-2xl compact-landscape:text-lg font-bold text-white truncate">
                {selectedOsuSet.title}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {selectedOsuSet.artist} · {Math.round(selectedOsuSet.bpm)} BPM
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTogglePreview(selectedOsuSet.previewUrl)}
              className="min-h-[44px] compact-landscape:min-h-[36px] px-3.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-md shrink-0"
            >
              <Volume2 className="w-4 h-4 text-pink-400" />
              {previewingUrl === selectedOsuSet.previewUrl ? '停止試聽' : '試聽'}
            </button>
          </div>
        </div>

        <div className="px-5 compact-landscape:px-4 pb-6 compact-landscape:pb-4 space-y-4 compact-landscape:space-y-2.5">
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-400">選擇譜面難度</div>
            {unpackingSet ? (
              <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-pink-400" />
                正在從網路鏡像下載並解壓譜面...
              </div>
            ) : unpackedDiffs.length > 0 ? (
              <div className="max-h-44 compact-landscape:max-h-28 overflow-y-auto space-y-1.5 pr-1">
                {unpackedDiffs.map((d, idx) => {
                  const isSel = idx === selectedUnpackedIdx;
                  return (
                    <button
                      key={d.filename}
                      type="button"
                      onClick={() => onSelectDiffIdx(idx)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                        isSel
                          ? 'bg-pink-500/15 border-pink-400/60 text-white'
                          : 'bg-white/[0.03] border-white/5 text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="text-sm font-medium truncate">{d.version}</span>
                      <span className="font-mono-num text-xs text-slate-400 shrink-0">
                        AR {d.ar} · CS {d.cs} · OD {d.od}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-400 py-2">找不到可用的標準模式難度</div>
            )}
          </div>

          {/* Quick Mod & Skin Cycle Row */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onUpdateMods((m) => ({ ...m, autoPlay: !m.autoPlay }))}
              className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                mods.autoPlay
                  ? 'bg-pink-500/20 border-pink-400 text-pink-300'
                  : 'bg-white/[0.03] border-white/10 text-slate-300'
              }`}
            >
              自動演示 {mods.autoPlay ? '開' : '關'}
            </button>
            <button
              type="button"
              onClick={cycleOwnedSkin}
              className="h-10 rounded-xl text-xs font-semibold border bg-white/[0.03] border-white/10 text-slate-200 truncate px-2"
            >
              皮膚：{activeSkin.name.split(' ')[0]}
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
              className="h-10 rounded-xl text-xs font-mono-num font-semibold border bg-white/[0.03] border-white/10 text-slate-200"
            >
              倍速 {mods.speedMultiplier}x
            </button>
          </div>

          {launchError && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              {launchError}
            </div>
          )}

          <div className="grid grid-cols-[1fr_auto] gap-2.5">
            <button
              type="button"
              disabled={launching || launchingEditor || unpackingSet || !activeDiff}
              onClick={onStartOsu}
              className="h-12 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {launching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  載入譜面中...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  開始遊玩 osu!
                </>
              )}
            </button>
            <button
              type="button"
              disabled={launching || launchingEditor || unpackingSet || !activeDiff}
              onClick={onEditOsu}
              className="h-12 px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {launchingEditor ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PenTool className="w-4 h-4" />
              )}
              自製譜面
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Sonolus / Project Sekai Detail
  const activeLevel =
    selectedSonolusGroup?.levels[selectedSonolusDiffIdx] ||
    selectedSonolusGroup?.levels[0] ||
    null;

  if (!selectedSonolusGroup || !activeLevel) {
    return (
      <div className="bg-[#111521] border border-white/10 rounded-3xl overflow-hidden">
        <img src={STAGE_BG} alt="SEKAI Stage" className="w-full h-56 object-cover opacity-50" />
        <div className="p-6 text-center text-sm text-slate-400">
          從左側曲庫點選任一世界企劃 (Sonolus) 歌曲即可選擇難度、開打或以此歌自製譜面
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#111521] border border-white/10 rounded-3xl overflow-hidden space-y-5 compact-landscape:space-y-3">
      <div className="relative h-48 compact-landscape:h-28 overflow-hidden">
        <CoverImage
          src={selectedSonolusGroup.coverUrl}
          alt={selectedSonolusGroup.title}
          proxy={useProxy && !selectedSonolusGroup.coverUrl.includes('storage.sekai.best')}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111521] via-[#111521]/55 to-transparent" />
        <div className="absolute bottom-4 compact-landscape:bottom-2.5 left-5 compact-landscape:left-4 right-5 compact-landscape:right-4 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-teal-300 font-medium">
              世界企劃 SEKAI · {activeLevel.difficultyTag} Lv.{activeLevel.rating}
            </div>
            <h2 className="font-display text-xl sm:text-2xl compact-landscape:text-lg font-bold text-white truncate">
              {selectedSonolusGroup.title}
            </h2>
            <p className="text-xs text-slate-300 truncate">
              {selectedSonolusGroup.artists} · {activeLevel.author || activeLevel.engineName}
            </p>
          </div>
          {selectedSonolusGroup.bgmUrl && (
            <button
              type="button"
              onClick={() => onTogglePreview(selectedSonolusGroup.bgmUrl)}
              className="min-h-[44px] compact-landscape:min-h-[36px] px-3.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-md shrink-0"
            >
              <Volume2 className="w-4 h-4 text-teal-400" />
              {previewingUrl === selectedSonolusGroup.bgmUrl ? '停止試聽' : '試聽'}
            </button>
          )}
        </div>
      </div>

      <div className="px-5 compact-landscape:px-4 pb-6 compact-landscape:pb-4 space-y-4 compact-landscape:space-y-2.5">
        {/* Difficulty Selector inside song detail */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-400">
            選擇譜面難度（共 {selectedSonolusGroup.levels.length} 種）
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {selectedSonolusGroup.levels.map((lvl, idx) => {
              const isSel = idx === selectedSonolusDiffIdx;
              const badgeCls =
                SEKAI_DIFF_BADGE[lvl.difficultyTag.toUpperCase()] ||
                'text-teal-300 border-teal-400/40 bg-teal-500/15';
              return (
                <button
                  key={lvl.name}
                  type="button"
                  onClick={() => onSelectSonolusDiffIdx(idx)}
                  className={`py-2 px-1.5 rounded-xl border text-center transition-all ${
                    isSel
                      ? `${badgeCls} ring-1 ring-white/40`
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <div className="text-[10px] font-bold tracking-wide truncate">
                    {lvl.difficultyTag}
                  </div>
                  <div className="font-mono-num text-xs font-bold mt-0.5">
                    Lv.{lvl.rating}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onUpdateMods((m) => ({ ...m, autoPlay: !m.autoPlay }))}
            className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
              mods.autoPlay
                ? 'bg-teal-500/20 border-teal-400 text-teal-300'
                : 'bg-white/[0.03] border-white/10 text-slate-300'
            }`}
          >
            自動演示 {mods.autoPlay ? '開' : '關'}
          </button>
          <button
            type="button"
            onClick={cycleOwnedSkin}
            className="h-10 rounded-xl text-xs font-semibold border bg-white/[0.03] border-white/10 text-slate-200 truncate px-2"
          >
            皮膚：{activeSkin.name.split(' ')[0]}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateMods((m) => ({
                ...m,
                sekaiNoteSpeed: m.sekaiNoteSpeed >= 11.5 ? 7.5 : m.sekaiNoteSpeed + 1,
              }))
            }
            className="h-10 rounded-xl text-xs font-mono-num font-semibold border bg-white/[0.03] border-white/10 text-slate-200"
          >
            流速 {mods.sekaiNoteSpeed.toFixed(1)}
          </button>
        </div>

        {launchError && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
            {launchError}
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-2.5">
          <button
            type="button"
            disabled={launching || launchingEditor}
            onClick={onStartSonolus}
            className="h-12 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {launching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                正在下載譜面...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                開始世界企劃 ({activeLevel.difficultyTag})
              </>
            )}
          </button>
          <button
            type="button"
            disabled={launching || launchingEditor}
            onClick={onEditSonolus}
            className="h-12 px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {launchingEditor ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <PenTool className="w-4 h-4" />
            )}
            自製譜面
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
      className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
        checked ? 'bg-teal-500' : 'bg-white/15'
      }`}
    >
      <div
        className={`w-6 h-6 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);
