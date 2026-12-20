import type { SonolusLevelItem, SonolusVocalOption } from '../types/rhythm';

export type SekaiSortMode = 'newest' | 'oldest' | 'level_desc' | 'level_asc';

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

interface MasterVocalChar {
  characterType?: string;
  characterId: number;
}

interface MasterVocal {
  id?: number;
  musicId: number;
  musicVocalType?: string;
  caption?: string;
  assetbundleName: string;
  characters?: MasterVocalChar[];
}

interface IndexedMusic {
  music: MasterMusic;
  diffs: MasterDifficulty[];
  maxLevel: number;
  minLevel: number;
  vocals: SonolusVocalOption[];
  titleNorm: string;
  titleRomaji: string;
  pronNorm: string;
  pronRomaji: string;
  creditsNorm: string;
  singersNorm: string;
}

interface CachedMasterDb {
  entries: IndexedMusic[];
}

const CHARACTER_MAP: Record<number, { name: string; aliases: string }> = {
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

const VOCAL_TYPE_PRIORITY: Record<string, number> = {
  sekai: 0,
  virtual_singer: 1,
  another_vocal: 2,
  april_fool_2022: 3,
  instrumental: 4,
};

const VOCAL_TYPE_FALLBACK_CAPTION: Record<string, string> = {
  sekai: 'SEKAI 版',
  virtual_singer: 'Virtual Singer 版',
  another_vocal: '角色獨唱/合唱',
  april_fool_2022: '愚人節特別版',
  instrumental: '純音樂伴奏',
};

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

const KANA_DIGRAPHS: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo', ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  てぃ: 'ti', でぃ: 'di', うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
};

const KANA_MONO: Record<string, string> = {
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

export function normalizeSekaiQueryText(input: string): string {
  return Array.from(input.normalize('NFKC').toLowerCase())
    .map((ch) => TRAD_TO_JP_KANJI[ch] || SIMPLIFIED_TO_JP_KANJI[ch] || ch)
    .join('')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

export function kanaToRomaji(input: string): string {
  const hira = normalizeSekaiQueryText(input);
  let out = '';
  for (let i = 0; i < hira.length; i++) {
    const ch = hira[i];
    if (ch === 'っ') {
      const nextTwo = hira.slice(i + 1, i + 3);
      const nextRom = KANA_DIGRAPHS[nextTwo] || KANA_MONO[hira[i + 1] || ''] || '';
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
    if (KANA_DIGRAPHS[pair]) {
      out += KANA_DIGRAPHS[pair];
      i++;
      continue;
    }
    out += KANA_MONO[ch] || ch;
  }
  return out;
}

function resolveVocalSingers(vocal: MasterVocal): { names: string; aliases: string } {
  const chars = Array.isArray(vocal.characters) ? vocal.characters : [];
  const names: string[] = [];
  const aliases: string[] = [];
  for (const c of chars) {
    const info = CHARACTER_MAP[Number(c.characterId)];
    if (info) {
      names.push(info.name);
      aliases.push(info.aliases);
    }
  }
  const namesStr = names.join(' · ');
  return {
    names: namesStr || vocal.caption || VOCAL_TYPE_FALLBACK_CAPTION[vocal.musicVocalType || ''] || '原聲版本',
    aliases: aliases.join(' '),
  };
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

    const vocalsByMusic = new Map<number, MasterVocal[]>();
    for (const v of vocals) {
      const arr = vocalsByMusic.get(v.musicId) || [];
      arr.push(v);
      vocalsByMusic.set(v.musicId, arr);
    }

    const entries: IndexedMusic[] = [];
    const orderedMusics = [...musics].sort((a, b) => b.id - a.id);

    for (const m of orderedMusics) {
      const rawDiffs = diffsByMusic.get(m.id) || [];
      const rawVocals = vocalsByMusic.get(m.id) || [];
      if (rawDiffs.length === 0 || rawVocals.length === 0) continue;

      const sortedDiffs = [...rawDiffs].sort(
        (a, b) =>
          DIFF_ORDER.indexOf(a.musicDifficulty.toLowerCase()) -
          DIFF_ORDER.indexOf(b.musicDifficulty.toLowerCase())
      );

      const sortedRawVocals = [...rawVocals].sort((a, b) => {
        const pa = VOCAL_TYPE_PRIORITY[a.musicVocalType || ''] ?? 9;
        const pb = VOCAL_TYPE_PRIORITY[b.musicVocalType || ''] ?? 9;
        return pa - pb;
      });

      const vocalOptions: SonolusVocalOption[] = [];
      const seenBundles = new Set<string>();
      const singerAliasChunks: string[] = [];

      for (const v of sortedRawVocals) {
        if (!v.assetbundleName || seenBundles.has(v.assetbundleName)) continue;
        seenBundles.add(v.assetbundleName);
        const resolved = resolveVocalSingers(v);
        singerAliasChunks.push(v.caption || '', resolved.names, resolved.aliases);
        const typeLabel = VOCAL_TYPE_FALLBACK_CAPTION[v.musicVocalType || ''] || '';
        const displayCaption =
          v.caption && v.caption !== resolved.names
            ? v.caption
            : typeLabel || resolved.names;
        vocalOptions.push({
          id: `${v.id ?? v.assetbundleName}`,
          caption: displayCaption,
          vocalType: v.musicVocalType || 'sekai',
          singers: resolved.names,
          bgmUrl: `https://storage.sekai.best/sekai-jp-assets/music/long/${v.assetbundleName}/${v.assetbundleName}.mp3`,
        });
      }

      if (vocalOptions.length === 0) continue;

      const levels = sortedDiffs.map((d) => d.playLevel || 0);
      const titleNorm = normalizeSekaiQueryText(m.title);
      const pronNorm = normalizeSekaiQueryText(m.pronunciation || '');

      entries.push({
        music: m,
        diffs: sortedDiffs,
        maxLevel: Math.max(...levels),
        minLevel: Math.min(...levels),
        vocals: vocalOptions,
        titleNorm,
        titleRomaji: kanaToRomaji(m.title),
        pronNorm,
        pronRomaji: kanaToRomaji(m.pronunciation || ''),
        creditsNorm: normalizeSekaiQueryText(
          `${m.composer || ''} ${m.lyricist || ''} ${m.arranger || ''} ${m.id}`
        ),
        singersNorm: normalizeSekaiQueryText(singerAliasChunks.join(' ')),
      });
    }

    cachedMasterDb = { entries };
    return cachedMasterDb;
  })();

  try {
    return await pendingLoad;
  } finally {
    pendingLoad = null;
  }
}

export async function searchStaticSekaiLibrary(
  query: string,
  page = 0,
  sortMode: SekaiSortMode = 'newest',
  pageSize = STATIC_SEKAI_PAGE_SIZE
): Promise<{ items: SonolusLevelItem[]; pageCount: number }> {
  const db = await loadSekaiMasterDb();
  const qRaw = query.trim().toLowerCase();
  const qNorm = normalizeSekaiQueryText(qRaw);
  const qCompact = qNorm.replace(/\s+/g, '');
  const qRomaji = kanaToRomaji(qNorm).replace(/\s+/g, '');

  const scored: { entry: IndexedMusic; score: number }[] = [];

  for (const entry of db.entries) {
    if (!qRaw) {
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
      (qNorm && entry.pronNorm.includes(qNorm)) ||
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

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (qRaw && b.score !== a.score) return b.score - a.score;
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

  const safePageSize = Math.max(1, pageSize);
  const pageCount = Math.max(0, Math.ceil(scored.length / safePageSize));
  const safePage = Math.max(0, page);
  const start = safePage * safePageSize;
  const slice = scored.slice(start, start + safePageSize);
  const results: SonolusLevelItem[] = [];

  for (const { entry } of slice) {
    const m = entry.music;
    const defaultVocal = entry.vocals[0];
    const paddedId = String(m.id).padStart(4, '0');
    const coverUrl = `https://storage.sekai.best/sekai-jp-assets/music/jacket/${m.assetbundleName}/${m.assetbundleName}.png`;

    for (const d of entry.diffs) {
      const diffLower = d.musicDifficulty.toLowerCase();
      results.push({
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
        bgmOffsetSec: typeof m.fillerSec === 'number' && Number.isFinite(m.fillerSec) ? m.fillerSec : 0,
        vocals: entry.vocals,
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
