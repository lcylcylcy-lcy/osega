import type {
  ClearRankTier,
  OsuBeatmapSet,
  PlayEngine,
  PlayResult,
  SonolusLevelItem,
} from '../types/rhythm';

const CLEAR_RECORDS_STORAGE_KEY = 'osega_clear_records_v1';

const TIER_RANK: Record<ClearRankTier, number> = {
  none: 0,
  clear: 1,
  fc: 2,
  ap: 3,
};

export type ClearRecordsMap = Record<string, ClearRankTier>;

export function normalizeSongMatchTitle(raw: string): string {
  return String(raw || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, '')
    .replace(/[~!@#$%^&*_+\-=|\\:;"'<>,.?/、。・！？」『』\s]/g, '')
    .trim();
}

export function normalizeDiffKey(raw: string): string {
  return String(raw || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .trim();
}

export function makeSekaiDiffKey(musicId: number | string | undefined, title: string, diffTag: string): string {
  const diffNorm = normalizeDiffKey(diffTag);
  if (musicId !== undefined && musicId !== null && Number.isFinite(Number(musicId)) && Number(musicId) > 0) {
    return `sekai:id:${Number(musicId)}:${diffNorm}`;
  }
  return `sekai:t:${normalizeSongMatchTitle(title)}:${diffNorm}`;
}

export function makeOsuDiffKey(setId: number | string | undefined, title: string, diffVersion: string): string {
  const diffNorm = normalizeDiffKey(diffVersion);
  if (setId !== undefined && setId !== null && Number.isFinite(Number(setId)) && Number(setId) > 0) {
    return `osu:id:${Number(setId)}:${diffNorm}`;
  }
  return `osu:t:${normalizeSongMatchTitle(title)}:${diffNorm}`;
}

export function makeTaikoDiffKey(setId: number | string | undefined, title: string, diffVersion: string): string {
  const diffNorm = normalizeDiffKey(diffVersion);
  if (setId !== undefined && setId !== null && Number.isFinite(Number(setId)) && Number(setId) > 0) {
    return `taiko:id:${Number(setId)}:${diffNorm}`;
  }
  return `taiko:t:${normalizeSongMatchTitle(title)}:${diffNorm}`;
}

export function computeClearTier(params: {
  engine: PlayEngine;
  cleared: boolean;
  autoPlay: boolean;
  great: number;
  good: number;
  bad: number;
  miss: number;
}): ClearRankTier {
  if (params.autoPlay || !params.cleared) return 'none';
  if (params.engine === 'taiko') {
    // Taiko rules: perfect=良, great=可, good=rolls, miss=不可
    if (params.miss === 0 && params.great === 0) {
      return 'ap';
    }
    if (params.miss === 0) {
      return 'fc';
    }
    return 'clear';
  }
  if (params.engine === 'osu') {
    if (params.miss === 0 && params.great === 0 && params.good === 0 && params.bad === 0) {
      return 'ap';
    }
    if (params.miss === 0) {
      return 'fc';
    }
    return 'clear';
  }
  // SEKAI rules: PERFECT + GREAT keep combo (FC when good/bad/miss === 0; AP when only PERFECT)
  if (params.great === 0 && params.good === 0 && params.bad === 0 && params.miss === 0) {
    return 'ap';
  }
  if (params.good === 0 && params.bad === 0 && params.miss === 0) {
    return 'fc';
  }
  return 'clear';
}

export function maxClearTier(a: ClearRankTier, b: ClearRankTier): ClearRankTier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

export function loadClearRecords(): ClearRecordsMap {
  try {
    const raw = localStorage.getItem(CLEAR_RECORDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: ClearRecordsMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'clear' || v === 'fc' || v === 'ap' || v === 'none') {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveClearRecords(records: ClearRecordsMap): void {
  try {
    localStorage.setItem(CLEAR_RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota failures
  }
}

export function mergeClearRecord(
  prev: ClearRecordsMap,
  keys: string[],
  nextTier: ClearRankTier
): ClearRecordsMap {
  if (nextTier === 'none' || keys.length === 0) return prev;
  let changed = false;
  const next = { ...prev };
  for (const key of keys) {
    if (!key) continue;
    const current = next[key] || 'none';
    const best = maxClearTier(current, nextTier);
    if (best !== current) {
      next[key] = best;
      changed = true;
    }
  }
  if (changed) {
    saveClearRecords(next);
    return next;
  }
  return prev;
}

export function buildRecordsFromHistory(
  existing: ClearRecordsMap,
  history: PlayResult[]
): ClearRecordsMap {
  if (!history || history.length === 0) return existing;
  const next = { ...existing };
  for (const h of history) {
    if (h.autoPlay || !h.cleared) continue;
    const tier = computeClearTier({
      engine: h.engine,
      cleared: h.cleared,
      autoPlay: h.autoPlay,
      great: h.great,
      good: h.good,
      bad: h.bad,
      miss: h.miss,
    });
    if (tier === 'none') continue;
    if (h.difficultyKey) {
      next[h.difficultyKey] = maxClearTier(next[h.difficultyKey] || 'none', tier);
    }
    const titleKey =
      h.engine === 'sekai'
        ? makeSekaiDiffKey(undefined, h.title, h.difficulty)
        : h.engine === 'taiko'
          ? makeTaikoDiffKey(undefined, h.title, h.difficulty)
          : makeOsuDiffKey(undefined, h.title, h.difficulty);
    next[titleKey] = maxClearTier(next[titleKey] || 'none', tier);
  }
  return next;
}

export function getSonolusDiffTier(
  level: SonolusLevelItem,
  records: ClearRecordsMap,
  history?: PlayResult[]
): ClearRankTier {
  let tier: ClearRankTier = 'none';
  if (level.musicId) {
    const kId = makeSekaiDiffKey(level.musicId, level.title, level.difficultyTag);
    if (records[kId]) tier = maxClearTier(tier, records[kId]);
  }
  const kTitle = makeSekaiDiffKey(undefined, level.title, level.difficultyTag);
  if (records[kTitle]) tier = maxClearTier(tier, records[kTitle]);
  const kName = `sekai:level:${level.name}`;
  if (records[kName]) tier = maxClearTier(tier, records[kName]);

  if (history && history.length > 0) {
    const normT = normalizeSongMatchTitle(level.title);
    const normD = normalizeDiffKey(level.difficultyTag);
    for (const h of history) {
      if (h.engine !== 'sekai' || h.autoPlay || !h.cleared) continue;
      if (
        normalizeDiffKey(h.difficulty) === normD &&
        normalizeSongMatchTitle(h.title) === normT
      ) {
        const hTier = computeClearTier(h);
        tier = maxClearTier(tier, hTier);
      }
    }
  }
  return tier;
}

export function getSonolusDiamonds(
  levels: SonolusLevelItem[],
  records: ClearRecordsMap,
  history?: PlayResult[]
): ClearRankTier[] {
  return levels.map((lv) => getSonolusDiffTier(lv, records, history));
}

export function getOsuDiffTier(
  set: OsuBeatmapSet,
  diffVersion: string,
  records: ClearRecordsMap,
  history?: PlayResult[]
): ClearRankTier {
  let tier: ClearRankTier = 'none';
  const kId = makeOsuDiffKey(set.id, set.title, diffVersion);
  if (records[kId]) tier = maxClearTier(tier, records[kId]);
  const kTitle = makeOsuDiffKey(undefined, set.title, diffVersion);
  if (records[kTitle]) tier = maxClearTier(tier, records[kTitle]);

  if (history && history.length > 0) {
    const normT = normalizeSongMatchTitle(set.title);
    const normD = normalizeDiffKey(diffVersion);
    for (const h of history) {
      if (h.engine !== 'osu' || h.autoPlay || !h.cleared) continue;
      if (
        normalizeDiffKey(h.difficulty) === normD &&
        normalizeSongMatchTitle(h.title) === normT
      ) {
        const hTier = computeClearTier(h);
        tier = maxClearTier(tier, hTier);
      }
    }
  }
  return tier;
}

export function getOsuDiamonds(
  set: OsuBeatmapSet,
  records: ClearRecordsMap,
  history?: PlayResult[]
): ClearRankTier[] {
  const stdDiffs = set.beatmaps.filter((b) => b.modeInt === 0);
  const list = stdDiffs.length > 0 ? stdDiffs : set.beatmaps;
  return list.map((b) => getOsuDiffTier(set, b.version, records, history));
}

export function getTaikoDiffTier(
  set: OsuBeatmapSet,
  diffVersion: string,
  records: ClearRecordsMap,
  history?: PlayResult[]
): ClearRankTier {
  let tier: ClearRankTier = 'none';
  const kId = makeTaikoDiffKey(set.id, set.title, diffVersion);
  if (records[kId]) tier = maxClearTier(tier, records[kId]);
  const kTitle = makeTaikoDiffKey(undefined, set.title, diffVersion);
  if (records[kTitle]) tier = maxClearTier(tier, records[kTitle]);

  if (history && history.length > 0) {
    const normT = normalizeSongMatchTitle(set.title);
    const normD = normalizeDiffKey(diffVersion);
    for (const h of history) {
      if (h.engine !== 'taiko' || h.autoPlay || !h.cleared) continue;
      if (
        normalizeDiffKey(h.difficulty) === normD &&
        normalizeSongMatchTitle(h.title) === normT
      ) {
        const hTier = computeClearTier(h);
        tier = maxClearTier(tier, hTier);
      }
    }
  }
  return tier;
}

export function getTaikoDiamonds(
  set: OsuBeatmapSet,
  records: ClearRecordsMap,
  history?: PlayResult[]
): ClearRankTier[] {
  const taikoDiffs = set.beatmaps.filter((b) => b.modeInt === 1);
  const list = taikoDiffs.length > 0 ? taikoDiffs : set.beatmaps;
  return list.map((b) => getTaikoDiffTier(set, b.version, records, history));
}

export function tierLabel(tier: ClearRankTier): string {
  switch (tier) {
    case 'ap':
      return 'ALL PERFECT';
    case 'fc':
      return 'FULL COMBO';
    case 'clear':
      return 'CLEAR';
    default:
      return '';
  }
}
