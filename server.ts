import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENT = 'BeatStageMobile/1.0 (+https://beatstage.local)';

interface CachedOsz {
  files: Map<string, Buffer>;
  lowerNameMap: Map<string, string>;
  createdAt: number;
}

const oszCache = new Map<string, CachedOsz>();
const MAX_OSZ_CACHE = 6;

function setCachedOsz(setId: string, entry: CachedOsz) {
  if (oszCache.size >= MAX_OSZ_CACHE) {
    const oldestKey = oszCache.keys().next().value;
    if (oldestKey) oszCache.delete(oldestKey);
  }
  oszCache.set(setId, entry);
}

function parseLocalize(raw: string | undefined): string {
  if (!raw) return '';
  if (!raw.startsWith('##LOCALIZE:')) return raw;
  try {
    const jsonStr = raw.slice('##LOCALIZE:'.length);
    const obj = JSON.parse(jsonStr) as Record<string, string>;
    return obj.zht || obj.ja || obj.en || obj.zhs || obj.ko || Object.values(obj)[0] || raw;
  } catch {
    return raw;
  }
}

function resolveSonolusUrl(baseOrigin: string, urlPath?: string): string {
  if (!urlPath) return '';
  if (urlPath.startsWith('http://') || urlPath.startsWith('https://')) {
    return urlPath;
  }
  return `${baseOrigin}${urlPath.startsWith('/') ? '' : '/'}${urlPath}`;
}

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseOsuHeaderQuick(text: string, filename: string) {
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

async function fetchAndCacheOsz(setId: string): Promise<CachedOsz> {
  const existing = oszCache.get(setId);
  if (existing) return existing;

  const mirrors = [
    `https://osu.direct/api/d/${encodeURIComponent(setId)}`,
    `https://catboy.best/d/${encodeURIComponent(setId)}`,
  ];

  let arrayBuf: ArrayBuffer | null = null;
  let lastErr = '';

  for (const url of mirrors) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'follow',
      });
      if (res.ok) {
        arrayBuf = await res.arrayBuffer();
        if (arrayBuf.byteLength > 1024) break;
      } else {
        lastErr = `HTTP ${res.status} from ${url}`;
      }
    } catch (err) {
      lastErr = String(err);
    }
  }

  if (!arrayBuf || arrayBuf.byteLength <= 1024) {
    throw new Error(`無法下載譜面壓縮檔 (${lastErr || 'empty response'})`);
  }

  const zip = await JSZip.loadAsync(arrayBuf);
  const files = new Map<string, Buffer>();
  const lowerNameMap = new Map<string, string>();

  const entries = Object.values(zip.files);
  for (const entry of entries) {
    if (entry.dir) continue;
    const buf = await entry.async('nodebuffer');
    files.set(entry.name, buf);
    lowerNameMap.set(entry.name.toLowerCase(), entry.name);
  }

  const cached: CachedOsz = { files, lowerNameMap, createdAt: Date.now() };
  setCachedOsz(setId, cached);
  return cached;
}

function getMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.osu')) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });

  // 1. Search osu! beatmapsets from public mirrors
  app.get('/api/osu/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const mode = String(req.query.mode ?? '0');
      const status = String(req.query.status || '');
      const offset = Number(req.query.offset || 0);
      const limit = Math.min(Number(req.query.limit || 24), 40);

      const mappedStatus =
        status === 'ranked' ? '1' : status === 'loved' ? '4' : status && status !== 'all' ? status : '';

      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (mode !== 'all') params.set('mode', mode);
      if (mappedStatus) params.set('status', mappedStatus);
      params.set('offset', String(Math.max(0, offset)));
      params.set('limit', String(limit));
      params.set('amount', String(limit));

      const neriParams = new URLSearchParams();
      if (q) neriParams.set('q', q);
      if (mode !== 'all') neriParams.set('m', mode);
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
          const response = await fetch(url, {
            headers: { 'User-Agent': USER_AGENT },
          });
          if (response.ok) {
            const raw = await response.text();
            if (!raw.trimStart().startsWith('<')) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                data = parsed;
                if (parsed.length > 0) break;
              }
            }
          } else {
            lastError = `HTTP ${response.status}`;
          }
        } catch (err) {
          lastError = String(err);
        }
      }

      if (!Array.isArray(data) || data.length === 0) {
        try {
          const sMode = mode === '1' ? 2 : mode === 'all' ? 3 : 1;
          const sClass = status === 'ranked' ? 1 : status === 'loved' ? 4 : 0xffffffff;
          const sType = q ? 4 : 2;
          const sayoUrl = `https://api.sayobot.cn/beatmaplist?L=${limit}&O=${Math.max(0, offset)}&T=${sType}&K=${encodeURIComponent(q)}&M=${sMode}&C=${sClass}`;
          const sayoRes = await fetch(sayoUrl, { headers: { 'User-Agent': USER_AGENT } });
          if (sayoRes.ok) {
            const sayoJson = (await sayoRes.json()) as { data?: Record<string, unknown>[] };
            if (Array.isArray(sayoJson?.data) && sayoJson.data.length > 0) {
              const items = sayoJson.data
                .map((item) => {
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
                        version: isTaiko ? 'Taiko' : mode === '1' ? 'Taiko' : 'Standard',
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
                  };
                })
                .filter(Boolean);
              if (items.length > 0) {
                res.json({ items, hasMore: items.length >= limit });
                return;
              }
            }
          }
        } catch (err) {
          lastError = String(err);
        }
      }

      if (!Array.isArray(data)) {
        res.status(502).json({ error: `網路曲庫暫時無法連線 (${lastError})` });
        return;
      }

      const items = data.map((set: Record<string, unknown>) => {
        const covers = (set.covers as Record<string, string> | undefined) || {};
        const beatmaps = Array.isArray(set.beatmaps) ? (set.beatmaps as Record<string, unknown>[]) : [];
        const filteredDiffs =
          mode === 'all'
            ? beatmaps.filter((b) => Number(b.mode_int) === 1 || Number(b.mode_int) === 0)
            : beatmaps.filter((b) => Number(b.mode_int) === Number(mode));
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

      res.json({
        items,
        hasMore: items.length >= limit,
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // 2. Download & unpack .osz beatmapset
  app.get('/api/osu/set/:setId', async (req, res) => {
    try {
      const setId = String(req.params.setId || '').replace(/[^0-9]/g, '');
      if (!setId) {
        res.status(400).json({ error: '無效的譜面 ID' });
        return;
      }

      const cached = await fetchAndCacheOsz(setId);
      const difficulties = [];

      for (const [name, buf] of cached.files.entries()) {
        if (name.toLowerCase().endsWith('.osu')) {
          const text = buf.toString('utf8');
          const header = parseOsuHeaderQuick(text, name);
          difficulties.push(header);
        }
      }

      difficulties.sort((a, b) => a.mode - b.mode || a.ar - b.ar);

      res.json({
        setId,
        difficulties,
      });
    } catch (err) {
      res.status(502).json({ error: String(err) });
    }
  });

  // 3. Serve unpacked file (.osu / audio / background) from cached .osz
  app.get('/api/osu/file/:setId', async (req, res) => {
    try {
      const setId = String(req.params.setId || '').replace(/[^0-9]/g, '');
      const name = String(req.query.name || '');
      if (!setId || !name) {
        res.status(400).json({ error: '缺少檔案參數' });
        return;
      }

      const cached = await fetchAndCacheOsz(setId);
      const exactKey =
        cached.files.has(name)
          ? name
          : cached.lowerNameMap.get(name.toLowerCase()) ||
            cached.lowerNameMap.get(name.replace(/\\/g, '/').toLowerCase());

      if (!exactKey) {
        res.status(404).json({ error: `在譜面壓縮檔中找不到檔案: ${name}` });
        return;
      }

      const buf = cached.files.get(exactKey)!;
      res.setHeader('Content-Type', getMimeType(exactKey));
      res.setHeader('Content-Length', String(buf.byteLength));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch (err) {
      res.status(502).json({ error: String(err) });
    }
  });

  const TRAD_TO_JP_KANJI: Record<string, string> = {
    櫻: '桜', 繪: '絵', 亞: '亜', 國: '国', 學: '学', 樂: '楽', 龍: '竜', 氣: '気',
    傳: '伝', 實: '実', 號: '号', 雙: '双', 應: '応', 體: '体', 萬: '万', 來: '来',
    晝: '昼', 關: '関', 變: '変', 聲: '声', 聽: '聴', 鐵: '鉄', 靈: '霊', 黑: '黒',
    黃: '黄', 貓: '猫', 獸: '獣', 戀: '恋', 澤: '沢', 濱: '浜', 劍: '剣', 寶: '宝',
    壞: '壊', 獨: '独', 戰: '戦', 戲: '戯', 斷: '断', 歡: '歓', 步: '歩', 殘: '残',
    淚: '涙', 淺: '浅', 滿: '満', 濕: '湿', 燒: '焼', 爭: '争', 畫: '画', 當: '当',
    發: '発', 盡: '尽', 碎: '砕', 禮: '礼', 祕: '秘', 稱: '称', 穩: '穏', 經: '経',
    繼: '継', 續: '続', 總: '総', 綠: '緑', 藝: '芸', 藥: '薬', 蟲: '虫', 裝: '装',
    觀: '観', 覺: '覚', 觸: '触', 譯: '訳', 讓: '譲', 讚: '賛', 轉: '転', 輕: '軽',
    辭: '辞', 醫: '医', 隱: '隠', 雜: '雑', 顏: '顔', 餘: '余', 驗: '験', 髮: '髪',
    點: '点', 齊: '斉', 廣: '広', 邊: '辺', 遙: '遥', 曉: '暁', 燈: '灯', 灣: '湾',
    迴: '回', 圓: '円', 團: '団', 圖: '図', 壓: '圧', 增: '増', 處: '処', 條: '条',
    榮: '栄', 樣: '様', 歸: '帰', 歲: '歳', 決: '決', 涉: '渉', 溫: '温', 滅: '滅',
    研: '研', 絲: '糸', 緣: '縁', 腦: '脳', 舉: '挙', 舊: '旧', 臺: '台', 與: '与',
    衛: '衛', 補: '補', 證: '証', 讀: '読', 賣: '売', 質: '質', 賴: '頼', 遲: '遅',
    釋: '釈', 鎮: '鎮', 雞: '鶏', 離: '離', 難: '難', 靜: '静', 顯: '顕', 願: '願',
    類: '類', 驅: '駆', 驛: '駅', 鬥: '闘', 默: '黙', 齒: '歯', 龜: '亀', 數: '数',
    區: '区', 單: '単', 嚴: '厳', 參: '参', 寫: '写', 專: '専', 對: '対', 將: '将',
    屬: '属', 廳: '庁', 彈: '弾', 擇: '択', 擔: '担', 據: '拠', 擴: '拡', 會: '会',
    檢: '検', 權: '権', 濟: '済', 營: '営', 獻: '献', 產: '産', 盤: '盤', 確: '確',
    禪: '禅', 稻: '稲', 競: '競', 簡: '簡', 糧: '糧', 維: '維', 編: '編', 練: '練',
    縣: '県', 縱: '縦', 纖: '繊', 翻: '翻', 聯: '聯', 臨: '臨', 蓋: '蓋', 藏: '蔵',
    虛: '虚', 複: '複', 親: '親', 計: '計', 討: '討', 訓: '訓', 記: '記', 設: '設',
    許: '許', 訴: '訴', 診: '診', 評: '評', 詞: '詞', 試: '試', 詩: '詩', 話: '話',
    該: '該', 詳: '詳', 認: '認', 誓: '誓', 誕: '誕', 語: '語', 誤: '誤', 說: '説',
    誰: '誰', 課: '課', 調: '調', 談: '談', 請: '請', 論: '論', 諸: '諸', 諾: '諾',
    謀: '謀', 謎: '謎', 講: '講', 謝: '謝', 識: '識', 警: '警', 議: '議', 護: '護',
    響: '響',
  };

  function toJapaneseKanjiVariant(input: string): string {
    return Array.from(input)
      .map((ch) => TRAD_TO_JP_KANJI[ch] || ch)
      .join('');
  }

  function katakanaToHiragana(input: string): string {
    return input.replace(/[\u30a1-\u30f6]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60)
    );
  }

  interface MasterMusicEntry {
    id: number;
    title: string;
    pronunciation?: string;
    lyricist?: string;
    composer?: string;
    arranger?: string;
    assetbundleName: string;
    fillerSec?: number;
  }
  interface MasterDiffEntry {
    musicId: number;
    musicDifficulty: string;
    playLevel: number;
  }
  interface MasterVocalEntry {
    id?: number;
    musicId: number;
    musicVocalType?: string;
    caption?: string;
    assetbundleName: string;
    characters?: Array<{ characterId: number }>;
  }

  const SEKAI_CHARACTERS: Record<number, { name: string; aliases: string }> = {
    1: { name: '星乃一歌', aliases: 'ichika hoshino 一歌' },
    2: { name: '天馬咲希', aliases: 'saki tenma 咲希' },
    3: { name: '望月穗波', aliases: 'honami mochizuki 穗波 穂波' },
    4: { name: '日野森志步', aliases: 'shiho hinomori 志步 志歩' },
    5: { name: '花里實乃理', aliases: 'minori hanasato 實乃理 実乃理' },
    6: { name: '桐谷遙', aliases: 'haruka kiritani 遙 遥' },
    7: { name: '桃井愛莉', aliases: 'airi momoi 愛莉' },
    8: { name: '日野森雫', aliases: 'shizuku hinomori 雫' },
    9: { name: '小豆澤心羽', aliases: 'kohane azusawa 心羽 こはね' },
    10: { name: '白石杏', aliases: 'an shiraishi 杏' },
    11: { name: '東雲彰人', aliases: 'akito shinonome 彰人' },
    12: { name: '青柳冬彌', aliases: 'toya aoyagi 冬彌 冬弥' },
    13: { name: '天馬司', aliases: 'tsukasa tenma 司' },
    14: { name: '鳳笑夢', aliases: 'emu otori 笑夢 えむ' },
    15: { name: '草薙寧寧', aliases: 'nene kusanagi 寧寧 寧々' },
    16: { name: '神代類', aliases: 'rui kamishiro 類' },
    17: { name: '宵崎奏', aliases: 'kanade yoisaki 奏' },
    18: { name: '朝比奈真冬', aliases: 'mafuyu asahina 真冬 まふゆ' },
    19: { name: '東雲繪名', aliases: 'ena shinonome 繪名 絵名' },
    20: { name: '曉山瑞希', aliases: 'mizuki akiyama 瑞希' },
    21: { name: '初音未來', aliases: 'hatsune miku 初音ミク ミク' },
    22: { name: '鏡音鈴', aliases: 'kagamine rin 鏡音リン リン' },
    23: { name: '鏡音連', aliases: 'kagamine len 鏡音レン レン' },
    24: { name: '巡音流歌', aliases: 'megurine luka 巡音ルカ ルカ' },
    25: { name: 'MEIKO', aliases: 'meiko メイコ' },
    26: { name: 'KAITO', aliases: 'kaito カイト' },
  };

  const SERVER_KANA_DIGRAPHS: Record<string, string> = {
    きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
    ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
    ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
    りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
    じゃ: 'ja', じゅ: 'ju', じょ: 'jo', びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
    ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo', ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
    てぃ: 'ti', でぃ: 'di', うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
  };

  const SERVER_KANA_MONO: Record<string, string> = {
    あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
    か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
    さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
    た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
    な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
    は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
    ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
    や: 'ya', ゆ: 'yu', よ: 'yo',
    ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
    わ: 'wa', を: 'o', ん: 'n',
    が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
    ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
    だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
    ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
    ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
    ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゃ: 'ya', ゅ: 'yu', ょ: 'yo',
  };

  function serverNormalizeText(input: string): string {
    return katakanaToHiragana(toJapaneseKanjiVariant(input.normalize('NFKC').toLowerCase()));
  }

  function serverKanaToRomaji(input: string): string {
    const hira = serverNormalizeText(input);
    let out = '';
    for (let i = 0; i < hira.length; i++) {
      const ch = hira[i];
      if (ch === 'っ') {
        const nextTwo = hira.slice(i + 1, i + 3);
        const nextRom = SERVER_KANA_DIGRAPHS[nextTwo] || SERVER_KANA_MONO[hira[i + 1] || ''] || '';
        if (nextRom && /^[a-z]/.test(nextRom)) {
          out += nextRom[0];
          continue;
        }
      }
      if (ch === 'ー') {
        if (out.length > 0 && /[aeiou]/.test(out[out.length - 1])) {
          out += out[out.length - 1];
        }
        continue;
      }
      const pair = hira.slice(i, i + 2);
      if (SERVER_KANA_DIGRAPHS[pair]) {
        out += SERVER_KANA_DIGRAPHS[pair];
        i++;
        continue;
      }
      out += SERVER_KANA_MONO[ch] || ch;
    }
    return out;
  }

  interface ServerIndexedSekaiMusic {
    music: MasterMusicEntry;
    diffs: MasterDiffEntry[];
    maxLevel: number;
    vocals: Array<{ id: string; caption: string; vocalType: string; singers: string; bgmUrl: string }>;
    titleNorm: string;
    titleRomaji: string;
    pronNorm: string;
    pronRomaji: string;
    creditsNorm: string;
    singersNorm: string;
  }

  let cachedSekaiMaster: {
    entries: ServerIndexedSekaiMusic[];
    fetchedAt: number;
  } | null = null;

  async function getSekaiMasterIndex() {
    if (cachedSekaiMaster && Date.now() - cachedSekaiMaster.fetchedAt < 1000 * 60 * 30) {
      return cachedSekaiMaster;
    }
    const base = 'https://sekai-world.github.io/sekai-master-db-diff';
    const [musics, diffs, vocals] = await Promise.all([
      fetch(`${base}/musics.json`, { signal: AbortSignal.timeout(12000) }).then((r) =>
        r.json() as Promise<MasterMusicEntry[]>
      ),
      fetch(`${base}/musicDifficulties.json`, { signal: AbortSignal.timeout(12000) }).then((r) =>
        r.json() as Promise<MasterDiffEntry[]>
      ),
      fetch(`${base}/musicVocals.json`, { signal: AbortSignal.timeout(12000) }).then((r) =>
        r.json() as Promise<MasterVocalEntry[]>
      ),
    ]);
    const diffsByMusic = new Map<number, MasterDiffEntry[]>();
    for (const d of diffs) {
      const arr = diffsByMusic.get(d.musicId) || [];
      arr.push(d);
      diffsByMusic.set(d.musicId, arr);
    }
    const vocalsByMusic = new Map<number, MasterVocalEntry[]>();
    for (const v of vocals) {
      const arr = vocalsByMusic.get(v.musicId) || [];
      arr.push(v);
      vocalsByMusic.set(v.musicId, arr);
    }

    const DIFF_ORDER = ['master', 'expert', 'append', 'hard', 'normal', 'easy'];
    const VOCAL_PRIORITY: Record<string, number> = {
      sekai: 0,
      virtual_singer: 1,
      another_vocal: 2,
      april_fool_2022: 3,
      instrumental: 4,
    };
    const VOCAL_CAPTION: Record<string, string> = {
      sekai: 'SEKAI 版',
      virtual_singer: 'Virtual Singer 版',
      another_vocal: '角色獨唱/合唱',
      april_fool_2022: '愚人節特別版',
      instrumental: '純音樂伴奏',
    };

    const entries: ServerIndexedSekaiMusic[] = [];
    for (const m of [...musics].sort((a, b) => b.id - a.id)) {
      const mDiffs = diffsByMusic.get(m.id) || [];
      const mVocals = vocalsByMusic.get(m.id) || [];
      if (mDiffs.length === 0 || mVocals.length === 0) continue;

      const sortedDiffs = [...mDiffs].sort(
        (a, b) =>
          DIFF_ORDER.indexOf(a.musicDifficulty.toLowerCase()) -
          DIFF_ORDER.indexOf(b.musicDifficulty.toLowerCase())
      );
      const sortedVocals = [...mVocals].sort(
        (a, b) =>
          (VOCAL_PRIORITY[a.musicVocalType || ''] ?? 9) -
          (VOCAL_PRIORITY[b.musicVocalType || ''] ?? 9)
      );

      const vocalOptions: ServerIndexedSekaiMusic['vocals'] = [];
      const seenBundles = new Set<string>();
      const singerChunks: string[] = [];

      for (const v of sortedVocals) {
        if (!v.assetbundleName || seenBundles.has(v.assetbundleName)) continue;
        seenBundles.add(v.assetbundleName);
        const chars = Array.isArray(v.characters) ? v.characters : [];
        const names: string[] = [];
        const aliases: string[] = [];
        for (const c of chars) {
          const info = SEKAI_CHARACTERS[Number(c.characterId)];
          if (info) {
            names.push(info.name);
            aliases.push(info.aliases);
          }
        }
        const singers =
          names.join(' · ') || v.caption || VOCAL_CAPTION[v.musicVocalType || ''] || '原聲版本';
        singerChunks.push(v.caption || '', singers, aliases.join(' '));
        const typeLabel = VOCAL_CAPTION[v.musicVocalType || ''] || '';
        const caption = v.caption && v.caption !== singers ? v.caption : typeLabel || singers;
        vocalOptions.push({
          id: `${v.id ?? v.assetbundleName}`,
          caption,
          vocalType: v.musicVocalType || 'sekai',
          singers,
          bgmUrl: `https://storage.sekai.best/sekai-jp-assets/music/long/${v.assetbundleName}/${v.assetbundleName}.mp3`,
        });
      }
      if (vocalOptions.length === 0) continue;

      entries.push({
        music: m,
        diffs: sortedDiffs,
        maxLevel: Math.max(...sortedDiffs.map((d) => d.playLevel || 0)),
        vocals: vocalOptions,
        titleNorm: serverNormalizeText(m.title),
        titleRomaji: serverKanaToRomaji(m.title),
        pronNorm: serverNormalizeText(m.pronunciation || ''),
        pronRomaji: serverKanaToRomaji(m.pronunciation || ''),
        creditsNorm: serverNormalizeText(
          `${m.composer || ''} ${m.lyricist || ''} ${m.arranger || ''} ${m.id}`
        ),
        singersNorm: serverNormalizeText(singerChunks.join(' ')),
      });
    }

    cachedSekaiMaster = {
      entries,
      fetchedAt: Date.now(),
    };
    return cachedSekaiMaster;
  }

  async function querySonolusServer(baseOrigin: string, serverKey: string, q: string, page: number) {
    const params = new URLSearchParams();
    params.set('page', String(page));
    if (q) {
      params.set('type', 'quick');
      params.set('keywords', q);
    }
    const url = `${baseOrigin}/sonolus/levels/list?${params.toString()}`;
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      throw new Error(`Sonolus 伺服器回應錯誤 (${response.status})`);
    }
    const rawText = await response.text();
    if (rawText.trimStart().startsWith('<')) {
      throw new Error('Sonolus 伺服器暫時回傳非 JSON 內容');
    }
    const json = JSON.parse(rawText) as {
      pageCount?: number;
      items?: Array<Record<string, unknown>>;
    };
    const rawItems = Array.isArray(json.items) ? json.items : [];
    const items = rawItems.map((item) => {
      const name = String(item.name || '');
      const tags = Array.isArray(item.tags) ? (item.tags as Array<{ title?: string }>) : [];
      const diffTag =
        tags.find((t) =>
          /#?(EASY|NORMAL|HARD|EXPERT|MASTER|APPEND)/i.test(String(t.title || ''))
        )?.title ||
        (name.includes('master')
          ? 'MASTER'
          : name.includes('expert')
            ? 'EXPERT'
            : name.includes('append')
              ? 'APPEND'
              : name.includes('hard')
                ? 'HARD'
                : name.includes('normal')
                  ? 'NORMAL'
                  : name.includes('easy')
                    ? 'EASY'
                    : 'CHART');

      const coverObj = item.cover as { url?: string } | undefined;
      const bgmObj = item.bgm as { url?: string } | undefined;
      const dataObj = item.data as { url?: string } | undefined;
      const engineObj = item.engine as { name?: string } | undefined;

      return {
        name,
        server: serverKey,
        title: parseLocalize(String(item.title || name)),
        artists: parseLocalize(String(item.artists || 'Project SEKAI')),
        author: parseLocalize(String(item.author || '')),
        rating: Number(item.rating || 25),
        difficultyTag: diffTag.replace(/^#/, '').toUpperCase(),
        coverUrl: resolveSonolusUrl(baseOrigin, coverObj?.url),
        bgmUrl: resolveSonolusUrl(baseOrigin, bgmObj?.url),
        dataUrl: resolveSonolusUrl(baseOrigin, dataObj?.url),
        engineName: String(engineObj?.name || 'next-sekai'),
      };
    });
    return {
      pageCount: typeof json.pageCount === 'number' ? json.pageCount : 1,
      items,
    };
  }

  // 4. Search Project Sekai (Sonolus / Master DB) charts
  app.get('/api/sonolus/search', async (req, res) => {
    try {
      const serverKey = String(req.query.server || 'sekai');
      const q = String(req.query.q || '').trim();
      const sortMode = String(req.query.sort || 'newest');
      const page = Math.max(0, Number(req.query.page || 0));

      if (serverKey === 'sekai') {
        try {
          const db = await getSekaiMasterIndex();
          const qNorm = serverNormalizeText(q);
          const qCompact = qNorm.replace(/\s+/g, '');
          const qRomaji = serverKanaToRomaji(qNorm).replace(/\s+/g, '');

          const scored: Array<{ entry: ServerIndexedSekaiMusic; score: number }> = [];
          for (const entry of db.entries) {
            if (!qNorm) {
              scored.push({ entry, score: 0 });
              continue;
            }
            const tCompact = entry.titleNorm.replace(/\s+/g, '');
            const pCompact = entry.pronNorm.replace(/\s+/g, '');
            const tRom = entry.titleRomaji.replace(/\s+/g, '');
            const pRom = entry.pronRomaji.replace(/\s+/g, '');

            let score = 0;
            if (entry.titleNorm === qNorm || (qCompact && tCompact === qCompact)) {
              score = 120;
            } else if (entry.titleNorm.startsWith(qNorm) || (qCompact && tCompact.startsWith(qCompact))) {
              score = 95;
            } else if (entry.titleNorm.includes(qNorm) || (qCompact && tCompact.includes(qCompact))) {
              score = 80;
            } else if (
              entry.pronNorm.includes(qNorm) ||
              (qCompact && pCompact.includes(qCompact)) ||
              (qRomaji.length >= 2 && (tRom.includes(qRomaji) || pRom.includes(qRomaji)))
            ) {
              score = 62;
            } else if (
              entry.singersNorm.includes(qNorm) ||
              (qCompact && entry.singersNorm.replace(/\s+/g, '').includes(qCompact))
            ) {
              score = 48;
            } else if (
              entry.creditsNorm.includes(qNorm) ||
              (qCompact && entry.creditsNorm.replace(/\s+/g, '').includes(qCompact))
            ) {
              score = 35;
            }
            if (score > 0) scored.push({ entry, score });
          }

          scored.sort((a, b) => {
            if (qNorm && b.score !== a.score) return b.score - a.score;
            if (sortMode === 'level_desc' && b.entry.maxLevel !== a.entry.maxLevel) {
              return b.entry.maxLevel - a.entry.maxLevel;
            }
            if (sortMode === 'level_asc' && a.entry.maxLevel !== b.entry.maxLevel) {
              return a.entry.maxLevel - b.entry.maxLevel;
            }
            if (sortMode === 'oldest') {
              return a.entry.music.id - b.entry.music.id;
            }
            return b.entry.music.id - a.entry.music.id;
          });

          const rawLimit = Number(req.query.limit || 15);
          const PAGE_SIZE = Number.isFinite(rawLimit)
            ? Math.max(1, Math.min(1000, Math.round(rawLimit)))
            : 15;
          const pageCount = Math.max(0, Math.ceil(scored.length / PAGE_SIZE));
          const slice = scored.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
          const items: Array<Record<string, unknown>> = [];

          for (const { entry } of slice) {
            const m = entry.music;
            const defaultVocal = entry.vocals[0];
            const paddedId = String(m.id).padStart(4, '0');
            const coverUrl = `https://storage.sekai.best/sekai-jp-assets/music/jacket/${m.assetbundleName}/${m.assetbundleName}.png`;
            for (const d of entry.diffs) {
              const diffLower = d.musicDifficulty.toLowerCase();
              items.push({
                name: `sekai-direct-${m.id}-${diffLower}`,
                server: 'sekai',
                musicId: m.id,
                title: m.title,
                artists: m.composer || defaultVocal.singers || 'Project SEKAI',
                author: '世界計畫 繽紛舞台！',
                rating: d.playLevel,
                difficultyTag: diffLower.toUpperCase(),
                coverUrl,
                bgmUrl: defaultVocal.bgmUrl,
                dataUrl: `https://storage.sekai.best/sekai-jp-assets/music/music_score/${paddedId}_01/${diffLower}.txt`,
                engineName: 'next-sekai',
                bgmOffsetSec:
                  typeof m.fillerSec === 'number' && Number.isFinite(m.fillerSec) ? m.fillerSec : 0,
                vocals: entry.vocals,
              });
            }
          }
          res.json({ pageCount, items });
          return;
        } catch {
          // Fall back to sonolus.sekai.best if sekai-master-db-diff is unreachable
        }
      }

      const baseOrigin =
        serverKey === 'untitled' ? 'https://untitledcharts.com' : 'https://sonolus.sekai.best';

      try {
        let result = await querySonolusServer(baseOrigin, serverKey, q, page);
        if (q && result.items.length === 0) {
          const jpVariant = toJapaneseKanjiVariant(q);
          if (jpVariant !== q) {
            const retryResult = await querySonolusServer(baseOrigin, serverKey, jpVariant, page);
            if (retryResult.items.length > 0) {
              result = retryResult;
            }
          }
        }
        res.json(result);
      } catch (err) {
        res.status(502).json({ error: String(err) });
      }
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // 5. Fetch & gunzip Sonolus LevelData
  app.get('/api/sonolus/leveldata', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!isSafeExternalHttpsUrl(targetUrl)) {
        res.status(400).json({ error: '無效的譜面資料網址' });
        return;
      }

      const response = await fetch(targetUrl, {
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!response.ok) {
        res.status(502).json({ error: `無法取得 Sonolus 譜面 (${response.status})` });
        return;
      }

      const rawBuf = Buffer.from(await response.arrayBuffer());
      let textBuf = rawBuf;
      // Check gzip magic bytes 0x1f 0x8b
      if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
        textBuf = zlib.gunzipSync(rawBuf);
      } else {
        try {
          textBuf = zlib.gunzipSync(rawBuf);
        } catch {
          textBuf = rawBuf;
        }
      }

      const parsed = JSON.parse(textBuf.toString('utf8'));
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // 6. CORS-safe media proxy for external BGM and cover jackets
  app.get('/api/proxy', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!isSafeExternalHttpsUrl(targetUrl)) {
        res.status(400).json({ error: '無效的媒體網址' });
        return;
      }

      const response = await fetch(targetUrl, {
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'follow',
      });

      if (!response.ok) {
        res.status(response.status).send('Upstream media error');
        return;
      }

      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      const buf = Buffer.from(await response.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(buf.byteLength));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch (err) {
      res.status(502).send(String(err));
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      base: '/',
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/osega', express.static(distPath));
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BeatStage server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
