import type { SonolusLevelItem } from '../types/rhythm';

interface MasterMusic {
  id: number;
  title: string;
  pronunciation?: string;
  lyricist?: string;
  composer?: string;
  arranger?: string;
  assetbundleName: string;
  publishedAt?: number;
  fillerSec?: number;
}

interface MasterDifficulty {
  musicId: number;
  musicDifficulty: string;
  playLevel: number;
}

interface MasterVocal {
  musicId: number;
  musicVocalType?: string;
  caption?: string;
  assetbundleName: string;
}

interface CachedMasterDb {
  musics: MasterMusic[];
  diffsByMusic: Map<number, MasterDifficulty[]>;
  vocalByMusic: Map<number, MasterVocal>;
}

let cachedMasterDb: CachedMasterDb | null = null;
let pendingLoad: Promise<CachedMasterDb> | null = null;

async function safeJsonFetch<T>(url: string, label: string): Promise<T> {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  const text = await res.text();
  const trimmed = text.trimStart();
  if (!res.ok || trimmed.startsWith('<')) {
    throw new Error(`${label}（HTTP ${res.status}）`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${label}（資料格式無效）`);
  }
}

async function loadSekaiMasterDb(): Promise<CachedMasterDb> {
  if (cachedMasterDb) return cachedMasterDb;
  if (pendingLoad) return pendingLoad;

  pendingLoad = (async () => {
    const base = 'https://sekai-world.github.io/sekai-master-db-diff';
    const [musics, diffs, vocals] = await Promise.all([
      safeJsonFetch<MasterMusic[]>(`${base}/musics.json`, '無法載入世界企劃曲目清單'),
      safeJsonFetch<MasterDifficulty[]>(`${base}/musicDifficulties.json`, '無法載入世界企劃難度清單'),
      safeJsonFetch<MasterVocal[]>(`${base}/musicVocals.json`, '無法載入世界企劃音源清單'),
    ]);

    const diffsByMusic = new Map<number, MasterDifficulty[]>();
    for (const d of diffs) {
      const arr = diffsByMusic.get(d.musicId) || [];
      arr.push(d);
      diffsByMusic.set(d.musicId, arr);
    }

    const vocalByMusic = new Map<number, MasterVocal>();
    for (const v of vocals) {
      const prev = vocalByMusic.get(v.musicId);
      if (!prev) {
        vocalByMusic.set(v.musicId, v);
      } else if (prev.musicVocalType !== 'sekai' && v.musicVocalType === 'sekai') {
        vocalByMusic.set(v.musicId, v);
      }
    }

    const orderedMusics = [...musics].sort((a, b) => b.id - a.id);
    cachedMasterDb = { musics: orderedMusics, diffsByMusic, vocalByMusic };
    return cachedMasterDb;
  })();

  try {
    return await pendingLoad;
  } finally {
    pendingLoad = null;
  }
}

const DIFF_ORDER = ['master', 'expert', 'append', 'hard', 'normal', 'easy'];
const STATIC_SEKAI_PAGE_SIZE = 15;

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
  絲: '糸', 緣: '縁', 腦: '脳', 舉: '挙', 舊: '旧', 臺: '台', 與: '与', 證: '証',
  讀: '読', 賣: '売', 賴: '頼', 遲: '遅', 釋: '釈', 鎮: '鎮', 雞: '鶏', 離: '離',
  難: '難', 靜: '静', 顯: '顕', 驅: '駆', 驛: '駅', 鬥: '闘', 默: '黙', 齒: '歯',
  龜: '亀', 數: '数', 區: '区', 單: '単', 嚴: '厳', 參: '参', 寫: '写', 專: '専',
  對: '対', 將: '将', 屬: '属', 廳: '庁', 彈: '弾', 擇: '択', 擔: '担', 據: '拠',
  擴: '拡', 會: '会', 檢: '検', 權: '権', 濟: '済', 營: '営', 獻: '献', 產: '産',
  盤: '盤', 確: '確', 禪: '禅', 稻: '稲', 簡: '簡', 糧: '糧', 維: '維', 編: '編',
  練: '練', 縣: '県', 縱: '縦', 纖: '繊', 翻: '翻', 聯: '聯', 臨: '臨', 蓋: '蓋',
  藏: '蔵', 虛: '虚', 複: '複', 親: '親', 計: '計', 討: '討', 訓: '訓', 記: '記',
  設: '設', 許: '許', 訴: '訴', 診: '診', 評: '評', 詞: '詞', 試: '試', 詩: '詩',
  話: '話', 該: '該', 詳: '詳', 認: '認', 誓: '誓', 誕: '誕', 語: '語', 誤: '誤',
  說: '説', 誰: '誰', 課: '課', 調: '調', 談: '談', 請: '請', 論: '論', 諸: '諸',
  諾: '諾', 謀: '謀', 謎: '謎', 講: '講', 謝: '謝', 識: '識', 警: '警', 議: '議',
  護: '護', 響: '響',
};

const SIMPLIFIED_TO_JP_KANJI: Record<string, string> = {
  樱: '桜', 绘: '絵', 亚: '亜', 国: '国', 学: '学', 乐: '楽', 龙: '竜', 气: '気',
  传: '伝', 实: '実', 号: '号', 双: '双', 应: '応', 体: '体', 万: '万', 来: '来',
  昼: '昼', 关: '関', 变: '変', 声: '声', 听: '聴', 铁: '鉄', 灵: '霊', 黑: '黒',
  黄: '黄', 猫: '猫', 兽: '獣', 恋: '恋', 泽: '沢', 剑: '剣', 宝: '宝', 坏: '壊',
  独: '独', 战: '戦', 戏: '戯', 断: '断', 欢: '歓', 步: '歩', 残: '残', 泪: '涙',
  浅: '浅', 满: '満', 湿: '湿', 烧: '焼', 争: '争', 画: '画', 当: '当', 发: '発',
  尽: '尽', 碎: '砕', 礼: '礼', 秘: '秘', 称: '称', 稳: '穏', 经: '経', 继: '継',
  续: '続', 总: '総', 绿: '緑', 艺: '芸', 药: '薬', 虫: '虫', 装: '装', 观: '観',
  觉: '覚', 触: '触', 译: '訳', 让: '譲', 赞: '賛', 转: '転', 轻: '軽', 辞: '辞',
  医: '医', 隐: '隠', 杂: '雑', 颜: '顔', 余: '余', 验: '験', 点: '点', 齐: '斉',
  广: '広', 边: '辺', 遥: '遥', 晓: '暁', 灯: '灯', 湾: '湾', 圆: '円', 团: '団',
  图: '図', 压: '圧', 增: '増', 处: '処', 条: '条', 荣: '栄', 样: '様', 归: '帰',
  岁: '歳', 决: '決', 涉: '渉', 温: '温', 灭: '滅', 丝: '糸', 缘: '縁', 脑: '脳',
  举: '挙', 旧: '旧', 台: '台', 与: '与', 证: '証', 读: '読', 卖: '売', 赖: '頼',
  迟: '遅', 释: '釈', 镇: '鎮', 鸡: '鶏', 离: '離', 难: '難', 静: '静', 显: '顕',
  驱: '駆', 驿: '駅', 斗: '闘', 默: '黙', 齿: '歯', 龟: '亀', 数: '数', 区: '区',
  单: '単', 严: '厳', 参: '参', 写: '写', 专: '専', 对: '対', 将: '将', 属: '属',
  厅: '庁', 弹: '弾', 择: '択', 担: '担', 据: '拠', 扩: '拡', 会: '会', 检: '検',
  权: '権', 济: '済', 营: '営', 献: '献', 产: '産', 两: '両',
};

function normalizeSekaiQueryText(input: string): string {
  return Array.from(input.normalize('NFKC').toLowerCase())
    .map((ch) => TRAD_TO_JP_KANJI[ch] || SIMPLIFIED_TO_JP_KANJI[ch] || ch)
    .join('')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

export async function searchStaticSekaiLibrary(
  query: string,
  page = 0
): Promise<{ items: SonolusLevelItem[]; pageCount: number }> {
  const db = await loadSekaiMasterDb();
  const q = query.trim().toLowerCase();
  const qNorm = normalizeSekaiQueryText(q);

  const matchedMusics = db.musics.filter((m) => {
    if (!q) return true;
    const rawHaystack = [
      m.title,
      m.pronunciation || '',
      m.composer || '',
      m.lyricist || '',
      m.arranger || '',
      String(m.id),
    ]
      .join(' ')
      .toLowerCase();
    return rawHaystack.includes(q) || normalizeSekaiQueryText(rawHaystack).includes(qNorm);
  });

  const pageCount = Math.max(0, Math.ceil(matchedMusics.length / STATIC_SEKAI_PAGE_SIZE));
  const safePage = Math.max(0, page);
  const start = safePage * STATIC_SEKAI_PAGE_SIZE;
  const results: SonolusLevelItem[] = [];
  const musicSlice = matchedMusics.slice(start, start + STATIC_SEKAI_PAGE_SIZE);

  for (const m of musicSlice) {
    const vocal = db.vocalByMusic.get(m.id);
    const diffs = db.diffsByMusic.get(m.id) || [];
    if (!vocal || diffs.length === 0) continue;

    const paddedId = String(m.id).padStart(4, '0');
    const coverUrl = `https://storage.sekai.best/sekai-jp-assets/music/jacket/${m.assetbundleName}/${m.assetbundleName}.png`;
    const bgmUrl = `https://storage.sekai.best/sekai-jp-assets/music/long/${vocal.assetbundleName}/${vocal.assetbundleName}.mp3`;

    const pickedDiffs = [...diffs].sort(
      (a, b) =>
        DIFF_ORDER.indexOf(a.musicDifficulty.toLowerCase()) -
        DIFF_ORDER.indexOf(b.musicDifficulty.toLowerCase())
    );

    const finalDiffs = pickedDiffs;

    for (const d of finalDiffs) {
      const diffLower = d.musicDifficulty.toLowerCase();
      results.push({
        name: `sekai-direct-${m.id}-${diffLower}`,
        server: 'sekai',
        title: m.title,
        artists: m.composer || vocal.caption || 'Project SEKAI',
        author: '世界計畫 繽紛舞台！',
        rating: d.playLevel,
        difficultyTag: diffLower.toUpperCase(),
        coverUrl,
        bgmUrl,
        dataUrl: `https://storage.sekai.best/sekai-jp-assets/music/music_score/${paddedId}_01/${diffLower}.txt`,
        engineName: 'next-sekai',
        bgmOffsetSec: typeof m.fillerSec === 'number' && Number.isFinite(m.fillerSec) ? m.fillerSec : 0,
      });
    }
  }

  return { items: results, pageCount };
}

function parseLocalize(raw: string | undefined): string {
  if (!raw) return '';
  if (!raw.startsWith('##LOCALIZE:')) return raw;
  try {
    const obj = JSON.parse(raw.slice('##LOCALIZE:'.length)) as Record<string, string>;
    return obj.zht || obj.ja || obj.en || obj.zhs || obj.ko || Object.values(obj)[0] || raw;
  } catch {
    return raw;
  }
}

export async function searchStaticUntitledLibrary(
  query: string,
  page = 0
): Promise<{ items: SonolusLevelItem[]; pageCount: number }> {
  const params = new URLSearchParams({ page: String(Math.max(0, page)) });
  if (query.trim()) {
    params.set('type', 'quick');
    params.set('keywords', query.trim());
  }
  const json = await safeJsonFetch<{ pageCount?: number; items?: Array<Record<string, unknown>> }>(
    `https://untitledcharts.com/sonolus/levels/list?${params.toString()}`,
    '無法載入 Untitled 曲庫'
  );
  const rawItems = Array.isArray(json.items) ? json.items : [];
  const items = rawItems.map((item) => {
    const name = String(item.name || '');
    const tags = Array.isArray(item.tags) ? (item.tags as Array<{ title?: string }>) : [];
    const diffTag =
      tags.find((t) => /#?(EASY|NORMAL|HARD|EXPERT|MASTER|APPEND)/i.test(String(t.title || '')))
        ?.title || 'CUSTOM';
    const coverObj = item.cover as { url?: string } | undefined;
    const bgmObj = item.bgm as { url?: string } | undefined;
    const dataObj = item.data as { url?: string } | undefined;
    const resolve = (u?: string) =>
      !u ? '' : u.startsWith('http') ? u : `https://untitledcharts.com${u.startsWith('/') ? '' : '/'}${u}`;

    return {
      name,
      server: 'untitled' as const,
      title: parseLocalize(String(item.title || name)),
      artists: parseLocalize(String(item.artists || 'UntitledCharts')),
      author: parseLocalize(String(item.author || '')),
      rating: Number(item.rating || 25),
      difficultyTag: diffTag.replace(/^#/, '').toUpperCase(),
      coverUrl: resolve(coverObj?.url),
      bgmUrl: resolve(bgmObj?.url),
      dataUrl: resolve(dataObj?.url),
      engineName: 'next-sekai',
    };
  });

  return {
    items,
    pageCount: typeof json.pageCount === 'number' ? json.pageCount : 1,
  };
}
