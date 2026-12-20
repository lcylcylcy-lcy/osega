import JSZip from 'jszip';
import type { OsuBeatmapSet, OsuUnpackedDiff } from '../types/rhythm';

interface CachedStaticOsz {
  filesLower: Map<string, ArrayBuffer>;
  difficulties: OsuUnpackedDiff[];
}

const staticOszCache = new Map<string, CachedStaticOsz>();
const MAX_STATIC_CACHE = 4;

function setStaticCache(setId: string, entry: CachedStaticOsz) {
  if (staticOszCache.size >= MAX_STATIC_CACHE) {
    const oldest = staticOszCache.keys().next().value;
    if (oldest) staticOszCache.delete(oldest);
  }
  staticOszCache.set(setId, entry);
}

function parseOsuHeaderQuick(text: string, filename: string): OsuUnpackedDiff {
  const lines = text.split(/\r?\n/);
  let section = '';
  let version = filename.replace(/\.osu$/i, '');
  let audioFilename = '';
  let mode = 0;
  let cs = 4;
  let ar = 9;
  let od = 8;
  let hp = 5;
  let title = '';
  let artist = '';
  let creator = '';
  let backgroundFilename = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1);
      if (section === 'TimingPoints' || section === 'HitObjects') break;
      continue;
    }
    if (section === 'General') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === 'AudioFilename') audioFilename = v;
        if (k === 'Mode') mode = Number(v) || 0;
      }
    } else if (section === 'Metadata') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === 'Version') version = v;
        if (k === 'TitleUnicode' && v) title = v;
        if (k === 'Title' && !title) title = v;
        if (k === 'ArtistUnicode' && v) artist = v;
        if (k === 'Artist' && !artist) artist = v;
        if (k === 'Creator') creator = v;
      }
    } else if (section === 'Difficulty') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = Number(line.slice(idx + 1).trim());
        if (!Number.isNaN(v)) {
          if (k === 'CircleSize') cs = v;
          if (k === 'ApproachRate') ar = v;
          if (k === 'OverallDifficulty') od = v;
          if (k === 'HPDrainRate') hp = v;
        }
      }
    } else if (section === 'Events') {
      if (!backgroundFilename && (line.startsWith('0,0,"') || line.startsWith('0, 0, "'))) {
        const match = line.match(/"([^"]+)"/);
        if (match) backgroundFilename = match[1];
      }
    }
  }

  return {
    filename,
    version,
    audioFilename,
    backgroundFilename,
    mode,
    cs,
    ar,
    od,
    hp,
    title,
    artist,
    creator,
  };
}

function mapSayobotList(raw: unknown, mode: 0 | 1 | 'all'): OsuBeatmapSet[] {
  if (!raw || typeof raw !== 'object') return [];
  const list = (raw as { data?: unknown }).data;
  if (!Array.isArray(list)) return [];
  return list
    .map((item: Record<string, unknown>) => {
      const sid = Number(item.sid || item.id || 0);
      if (!sid) return null;
      const modesMask = Number(item.modes || 0);
      const isTaiko = Boolean(modesMask & 2);
      const statusNum = Number(item.approved ?? 0);
      const statusStr =
        statusNum === 1 || statusNum === 2
          ? 'ranked'
          : statusNum === 4
            ? 'loved'
            : statusNum === 3
              ? 'qualified'
              : 'pending';
      return {
        id: sid,
        title: String(item.titleU || item.title || 'Unknown Title'),
        titleAscii: String(item.title || ''),
        artist: String(item.artistU || item.artist || 'Unknown Artist'),
        creator: String(item.creator || 'Mapper'),
        bpm: Number(item.bpm || 120),
        status: statusStr,
        favouriteCount: Number(item.favourite_count || 0),
        playCount: Number(item.play_count || 0),
        coverUrl: `https://cdn.sayobot.cn:25225/beatmaps/${sid}/covers/cover.jpg`,
        previewUrl: `https://b.ppy.sh/preview/${sid}.mp3`,
        beatmaps: [
          {
            id: sid,
            version: isTaiko ? 'Taiko' : mode === 1 ? 'Taiko' : 'Standard',
            stars: Number(item.star || 0),
            ar: 9,
            od: 6,
            cs: 4,
            hp: 5,
            bpm: Number(item.bpm || 120),
            length: Number(item.length || 0),
            modeInt: isTaiko ? 1 : 0,
          },
        ],
      } as OsuBeatmapSet;
    })
    .filter((x): x is OsuBeatmapSet => Boolean(x));
}

export async function searchOsuDirect(
  query: string,
  status: 'ranked' | 'loved' | 'all',
  limit = 24,
  offset = 0,
  mode: 0 | 1 | 'all' = 0
): Promise<OsuBeatmapSet[]> {
  const mappedStatus = status === 'ranked' ? '1' : status === 'loved' ? '4' : '';
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (mode !== 'all') params.set('mode', String(mode));
  if (mappedStatus) params.set('status', mappedStatus);
  params.set('offset', String(Math.max(0, offset)));
  params.set('limit', String(limit));
  params.set('amount', String(limit));

  const neriParams = new URLSearchParams();
  if (query.trim()) neriParams.set('q', query.trim());
  if (mode !== 'all') neriParams.set('m', String(mode));
  if (mappedStatus) neriParams.set('s', mappedStatus);
  neriParams.set('ps', String(limit));
  neriParams.set('p', String(Math.floor(Math.max(0, offset) / Math.max(1, limit))));

  const endpoints = [
    `https://osu.direct/api/v2/search?${params.toString()}`,
    `https://catboy.best/api/v2/search?${params.toString()}`,
    `https://api.nerinyan.moe/search?${neriParams.toString()}`,
  ];

  let data: unknown = null;
  let lastError = '';

  for (const url of endpoints) {
    try {
      const res = await fetch(url, { referrerPolicy: 'no-referrer' });
      const text = await res.text();
      const trimmed = text.trimStart();
      if (!res.ok || trimmed.startsWith('<')) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        data = parsed;
        if (parsed.length > 0) break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  // Fallback mirror: Sayobot (massive Asian/Anime/Vocaloid/Taiko mirror)
  if (!Array.isArray(data) || data.length === 0) {
    try {
      const sMode = mode === 1 ? 2 : mode === 'all' ? 3 : 1; // 1=std, 2=taiko, 3=std|taiko
      const sClass = status === 'ranked' ? 1 : status === 'loved' ? 4 : 0xffffffff;
      const sType = query.trim() ? 4 : 2;
      const sayoUrl = `https://api.sayobot.cn/beatmaplist?L=${limit}&O=${Math.max(0, offset)}&T=${sType}&K=${encodeURIComponent(query.trim())}&M=${sMode}&C=${sClass}`;
      const res = await fetch(sayoUrl, { referrerPolicy: 'no-referrer' });
      if (res.ok) {
        const parsed = await res.json();
        const mapped = mapSayobotList(parsed, mode);
        if (mapped.length > 0) return mapped;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (!Array.isArray(data)) {
    throw new Error(`無法連線至網路曲庫（${lastError || '請檢查網路連線'}）`);
  }

  return data.map((set: Record<string, unknown>) => {
    const covers = (set.covers as Record<string, string> | undefined) || {};
    const beatmaps = Array.isArray(set.beatmaps) ? (set.beatmaps as Record<string, unknown>[]) : [];
    const filteredDiffs =
      mode === 'all'
        ? beatmaps.filter((b) => Number(b.mode_int) === 1 || Number(b.mode_int) === 0)
        : beatmaps.filter((b) => Number(b.mode_int) === mode);
    const sortedDiffs = (filteredDiffs.length > 0 ? filteredDiffs : beatmaps)
      .sort((a, b) => {
        if (mode === 'all') {
          const aTaiko = Number(a.mode_int) === 1 ? 0 : 1;
          const bTaiko = Number(b.mode_int) === 1 ? 0 : 1;
          if (aTaiko !== bTaiko) return aTaiko - bTaiko;
        }
        return Number(a.difficulty_rating || 0) - Number(b.difficulty_rating || 0);
      })
      .map((b) => ({
        id: Number(b.id),
        version: String(b.version || ''),
        stars: Number(b.difficulty_rating || 0),
        ar: Number(b.ar || 9),
        od: Number(b.accuracy || 8),
        cs: Number(b.cs || 4),
        hp: Number(b.drain || 5),
        bpm: Number(b.bpm || set.bpm || 120),
        length: Number(b.total_length || 0),
        modeInt: Number(b.mode_int || 0),
      }));

    return {
      id: Number(set.id),
      title: String(set.title_unicode || set.title || 'Unknown Title'),
      titleAscii: String(set.title || ''),
      artist: String(set.artist_unicode || set.artist || 'Unknown Artist'),
      creator: String(set.creator || 'Mapper'),
      bpm: Number(set.bpm || 120),
      status: String(set.status || 'ranked'),
      favouriteCount: Number(set.favourite_count || 0),
      playCount: Number(set.play_count || 0),
      coverUrl: covers['card@2x'] || covers.card || covers.cover || '',
      previewUrl: String(set.preview_url || `https://b.ppy.sh/preview/${set.id}.mp3`),
      beatmaps: sortedDiffs,
    };
  });
}

export async function unpackOsuSetStatic(setId: string | number): Promise<CachedStaticOsz> {
  const cleanId = String(setId).replace(/[^0-9]/g, '');
  const existing = staticOszCache.get(cleanId);
  if (existing) return existing;

  const mirrors = [
    `https://osu.direct/api/d/${encodeURIComponent(cleanId)}`,
    `https://api.nerinyan.moe/d/${encodeURIComponent(cleanId)}?noVideo=1`,
    `https://dl.sayobot.cn/beatmaps/download/novideo/${encodeURIComponent(cleanId)}`,
  ];

  let buf: ArrayBuffer | null = null;
  let lastErr = '';

  for (const url of mirrors) {
    try {
      const res = await fetch(url, { referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const candidate = await res.arrayBuffer();
      if (candidate.byteLength > 1024) {
        buf = candidate;
        break;
      }
      lastErr = '檔案內容空白';
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  if (!buf) {
    throw new Error(`無法下載 osu! 譜面壓縮檔（${lastErr || '請檢查網路連線或重試'}）`);
  }

  const zip = await JSZip.loadAsync(buf);
  const filesLower = new Map<string, ArrayBuffer>();
  const difficulties: OsuUnpackedDiff[] = [];

  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const arrBuf = await entry.async('arraybuffer');
    filesLower.set(entry.name.toLowerCase(), arrBuf);
    if (entry.name.toLowerCase().endsWith('.osu')) {
      const text = new TextDecoder('utf-8').decode(arrBuf);
      difficulties.push(parseOsuHeaderQuick(text, entry.name));
    }
  }

  difficulties.sort((a, b) => a.mode - b.mode || a.ar - b.ar);
  const cached: CachedStaticOsz = { filesLower, difficulties };
  setStaticCache(cleanId, cached);
  return cached;
}

export async function getStaticOsuFileBuffer(
  setId: string | number,
  filename: string
): Promise<ArrayBuffer> {
  const cached = await unpackOsuSetStatic(setId);
  const norm = filename.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const exact = cached.filesLower.get(norm) || cached.filesLower.get(filename.toLowerCase());
  if (exact) return exact;

  const baseName = norm.split('/').pop() || norm;
  for (const [k, v] of cached.filesLower.entries()) {
    if (k.toLowerCase().endsWith(baseName)) return v;
  }
  throw new Error(`譜面中找不到檔案：${filename}`);
}
