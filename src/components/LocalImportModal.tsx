import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import {
  Upload,
  X,
  FileAudio,
  FileText,
  Image as ImageIcon,
  Wand2,
  PenTool,
  Play,
  Loader2,
} from 'lucide-react';
import type {
  CompactChartConnector,
  CompactChartNote,
  EditorSongSource,
  LibraryEngine,
  ParsedOsuBeatmap,
  ParsedSekaiChart,
  SkinUiTheme,
} from '../types/rhythm';
import { parseOsuBeatmap } from '../utils/osuParser';
import { parseSonolusLevelData, parseSusChart } from '../utils/sonolusParser';
import { rhythmAudio } from '../utils/soundFx';
import {
  analyzeAudioAndGenerateChart,
  type AutoChartDifficulty,
} from '../utils/autoChartGenerator';
import {
  blobToPersistableDataUrl,
  saveLocalAudioBlob,
  saveLocalChartRecord,
  saveLocalChartRecords,
} from '../utils/localChartsDb';
import type { LocalChartRecord } from '../types/rhythm';

interface LocalImportModalProps {
  skinUi?: SkinUiTheme;
  onClose: () => void;
  onSavedToLocal?: (records: LocalChartRecord[]) => void;
  onPlayOsu: (beatmap: ParsedOsuBeatmap, audioBuffer: AudioBuffer, coverUrl: string) => void;
  onPlaySekai: (
    chart: ParsedSekaiChart,
    audioBuffer: AudioBuffer,
    title: string,
    artist: string,
    difficulty: string,
    coverUrl?: string
  ) => void;
  onOpenEditor: (payload: {
    song: EditorSongSource;
    audioBuffer: AudioBuffer;
    initialEngine: LibraryEngine;
    initialNotes?: CompactChartNote[];
    initialConnectors?: CompactChartConnector[];
  }) => void;
}

export const LocalImportModal: React.FC<LocalImportModalProps> = ({
  skinUi,
  onClose,
  onSavedToLocal,
  onPlayOsu,
  onPlaySekai,
  onOpenEditor,
}) => {
  const [mode, setMode] = useState<'custom' | 'osz' | 'sekai'>('custom');

  // Custom song + background + auto/manual chart state
  const [customAudioFile, setCustomAudioFile] = useState<File | null>(null);
  const [customBgFile, setCustomBgFile] = useState<File | null>(null);
  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customArtist, setCustomArtist] = useState<string>('');
  const [customEngine, setCustomEngine] = useState<LibraryEngine>('sekai');
  const [autoDiff, setAutoDiff] = useState<AutoChartDifficulty>('normal');
  const [analyzingMsg, setAnalyzingMsg] = useState<string>('');

  // .osz state
  const [oszDiffs, setOszDiffs] = useState<{ name: string; parsed: ParsedOsuBeatmap }[]>([]);
  const [oszFiles, setOszFiles] = useState<Map<string, ArrayBuffer> | null>(null);

  // .sus / .json state
  const [chartFile, setChartFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [sekaiBgUrl, setSekaiBgUrl] = useState<string>('');

  const [sekaiBgFile, setSekaiBgFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      // Keep created object URLs alive only until launch; modal close does not revoke active sessions
    };
  }, []);

  const handlePickBgFile = (file: File | null, target: 'custom' | 'sekai') => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('請選擇圖片檔案（JPG / PNG / WebP）作為背景圖');
      return;
    }
    setError('');
    const url = URL.createObjectURL(file);
    if (target === 'custom') {
      if (customBgUrl.startsWith('blob:')) URL.revokeObjectURL(customBgUrl);
      setCustomBgFile(file);
      setCustomBgUrl(url);
    } else {
      if (sekaiBgUrl.startsWith('blob:')) URL.revokeObjectURL(sekaiBgUrl);
      setSekaiBgFile(file);
      setSekaiBgUrl(url);
    }
  };

  const handlePickCustomAudio = (file: File | null) => {
    if (!file) return;
    setError('');
    setCustomAudioFile(file);
    if (!customTitle.trim()) {
      setCustomTitle(file.name.replace(/\.[^/.]+$/, ''));
    }
    if (!customArtist.trim()) {
      setCustomArtist('本地音樂');
    }
  };

  const decodeCustomAudio = async (): Promise<{ buffer: AudioBuffer; raw: ArrayBuffer }> => {
    if (!customAudioFile) {
      throw new Error('請先選擇歌曲音訊檔 (.mp3 / .ogg / .wav / .m4a)');
    }
    const raw = await customAudioFile.arrayBuffer();
    const buffer = await rhythmAudio.decodeAudio(raw.slice(0));
    return { buffer, raw };
  };

  const handleAutoPlay = async () => {
    try {
      setLoading(true);
      setError('');
      setAnalyzingMsg('正在解碼音訊...');
      const { buffer: audioBuffer, raw: rawAudio } = await decodeCustomAudio();
      setAnalyzingMsg('正在分析音軌節拍與重拍強弱...');
      const title = customTitle.trim() || customAudioFile?.name.replace(/\.[^/.]+$/, '') || '自訂曲目';
      const artist = customArtist.trim() || '本地音樂';
      const persistCover = customBgFile ? await blobToPersistableDataUrl(customBgFile) : customBgUrl;

      const generated = analyzeAudioAndGenerateChart(audioBuffer, {
        engine: customEngine,
        difficulty: autoDiff,
        title,
        artist,
        coverUrl: persistCover,
      });

      const songKey = `local_song_${title.toLowerCase().replace(/\s+/g, '_')}_${Math.round(audioBuffer.duration)}`;
      const audioKey = `audio_${songKey}`;
      await saveLocalAudioBlob(audioKey, rawAudio, customAudioFile?.type || 'audio/mpeg');
      const rec: LocalChartRecord = {
        id: `local_${Date.now()}_${autoDiff}`,
        songKey,
        source: 'generated',
        engine: customEngine,
        title,
        artist,
        difficultyLabel: generated.difficultyLabel,
        rating: generated.rating,
        bpm: generated.bpm,
        coverUrl: persistCover,
        durationMs: Math.round(audioBuffer.duration * 1000),
        audioKey,
        format: 'compact',
        notes: generated.notes,
        connectors: generated.connectors,
        createdAt: Date.now(),
      };
      await saveLocalChartRecord(rec);
      onSavedToLocal?.([rec]);

      if (customEngine === 'sekai') {
        onPlaySekai(
          generated.sekaiChart,
          audioBuffer,
          title,
          artist,
          generated.difficultyLabel,
          persistCover || customBgUrl
        );
      } else {
        onPlayOsu(generated.osuBeatmap, audioBuffer, persistCover || customBgUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setAnalyzingMsg('');
    }
  };

  const handleAutoGenerateAllToLibrary = async () => {
    try {
      setLoading(true);
      setError('');
      setAnalyzingMsg('正在解碼音訊並儲存歌曲...');
      const { buffer: audioBuffer, raw: rawAudio } = await decodeCustomAudio();
      const title = customTitle.trim() || customAudioFile?.name.replace(/\.[^/.]+$/, '') || '自訂曲目';
      const artist = customArtist.trim() || '本地音樂';
      const persistCover = customBgFile ? await blobToPersistableDataUrl(customBgFile) : customBgUrl;

      const songKey = `local_song_${title.toLowerCase().replace(/\s+/g, '_')}_${Math.round(audioBuffer.duration)}`;
      const audioKey = `audio_${songKey}`;
      await saveLocalAudioBlob(audioKey, rawAudio, customAudioFile?.type || 'audio/mpeg');

      const diffs: AutoChartDifficulty[] = ['easy', 'normal', 'hard', 'expert'];
      const records: LocalChartRecord[] = [];
      for (const d of diffs) {
        setAnalyzingMsg(`正在生成 ${d.toUpperCase()} 難度譜面...`);
        const generated = analyzeAudioAndGenerateChart(audioBuffer, {
          engine: customEngine,
          difficulty: d,
          title,
          artist,
          coverUrl: persistCover,
        });
        records.push({
          id: `local_${songKey}_${customEngine}_${d}`,
          songKey,
          source: 'generated',
          engine: customEngine,
          title,
          artist,
          difficultyLabel: generated.difficultyLabel,
          rating: generated.rating,
          bpm: generated.bpm,
          coverUrl: persistCover,
          durationMs: Math.round(audioBuffer.duration * 1000),
          audioKey,
          format: 'compact',
          notes: generated.notes,
          connectors: generated.connectors,
          createdAt: Date.now() + diffs.indexOf(d),
        });
      }
      await saveLocalChartRecords(records);
      onSavedToLocal?.(records);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setAnalyzingMsg('');
    }
  };

  const handleOpenInEditor = async (autoGenerateFirst: boolean) => {
    try {
      setLoading(true);
      setError('');
      setAnalyzingMsg(autoGenerateFirst ? '正在分析節拍並生成初始譜面...' : '正在載入音訊進編輯器...');
      const { buffer: audioBuffer } = await decodeCustomAudio();
      const title = customTitle.trim() || customAudioFile?.name.replace(/\.[^/.]+$/, '') || '自訂曲目';
      const artist = customArtist.trim() || '本地音樂';

      let bpm = 120;
      let initialNotes: CompactChartNote[] | undefined;
      let initialConnectors: CompactChartConnector[] | undefined;

      if (autoGenerateFirst) {
        const generated = analyzeAudioAndGenerateChart(audioBuffer, {
          engine: customEngine,
          difficulty: autoDiff,
          title,
          artist,
          coverUrl: customBgUrl,
        });
        bpm = generated.bpm;
        initialNotes = generated.notes;
        initialConnectors = generated.connectors;
      }

      onOpenEditor({
        song: {
          title,
          artist,
          bpm,
          coverUrl: customBgUrl,
          audioSourceType: 'url',
          audioSourceUrl: '',
          isLocalAudio: true,
        },
        audioBuffer,
        initialEngine: customEngine,
        initialNotes,
        initialConnectors,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setAnalyzingMsg('');
    }
  };

  const handleOszPick = async (file: File) => {
    try {
      setLoading(true);
      setError('');
      const buf = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const fileMap = new Map<string, ArrayBuffer>();
      const diffs: { name: string; parsed: ParsedOsuBeatmap; rawText: string }[] = [];

      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const arrBuf = await entry.async('arraybuffer');
        fileMap.set(entry.name.toLowerCase(), arrBuf);
        if (entry.name.toLowerCase().endsWith('.osu')) {
          const text = new TextDecoder('utf-8').decode(arrBuf);
          diffs.push({ name: entry.name, parsed: parseOsuBeatmap(text), rawText: text });
        }
      }

      if (diffs.length === 0) {
        throw new Error('壓縮檔內沒有找到 .osu 譜面檔案');
      }
      setOszFiles(fileMap);
      setOszDiffs(diffs);

      // Persist all difficulties from this .osz into IndexedDB 匯入/自製 category
      try {
        const firstDiff = diffs[0].parsed;
        const audioRaw = fileMap.get(firstDiff.audioFilename.toLowerCase());
        if (audioRaw) {
          const songKey = `osz_${file.name.toLowerCase().replace(/\W+/g, '_')}`;
          const audioKey = `audio_${songKey}`;
          await saveLocalAudioBlob(audioKey, audioRaw, 'audio/mpeg');
          let persistCover = '';
          if (firstDiff.backgroundFilename) {
            const bgRaw = fileMap.get(firstDiff.backgroundFilename.toLowerCase());
            if (bgRaw) {
              persistCover = await blobToPersistableDataUrl(new Blob([bgRaw]));
            }
          }
          const records: LocalChartRecord[] = diffs.map((d, idx) => ({
            id: `${songKey}_${idx}_${d.name.replace(/\W+/g, '_')}`,
            songKey,
            source: 'imported',
            engine: 'osu',
            title: d.parsed.title || file.name.replace(/\.osz$/i, ''),
            artist: d.parsed.artist || '本地匯入',
            difficultyLabel: d.parsed.version || `Diff ${idx + 1}`,
            rating: Math.round((d.parsed.ar + d.parsed.od) * 1.4),
            bpm:
              d.parsed.timingPoints[0]?.beatLength > 0
                ? Math.round(60000 / d.parsed.timingPoints[0].beatLength)
                : 120,
            coverUrl: persistCover,
            durationMs: d.parsed.durationMs,
            audioKey,
            format: 'osu_raw',
            rawText: d.rawText,
            createdAt: Date.now() + idx,
          }));
          await saveLocalChartRecords(records);
          onSavedToLocal?.(records);
        }
      } catch {
        // non-fatal IndexedDB persistence fallback
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const launchOszDiff = async (diff: ParsedOsuBeatmap) => {
    if (!oszFiles) return;
    try {
      setLoading(true);
      setError('');
      const audioBufRaw = oszFiles.get(diff.audioFilename.toLowerCase());
      if (!audioBufRaw) {
        throw new Error(`找不到音訊檔：${diff.audioFilename}`);
      }
      const audioBuffer = await rhythmAudio.decodeAudio(audioBufRaw.slice(0));
      let coverUrl = '';
      if (diff.backgroundFilename) {
        const bgRaw = oszFiles.get(diff.backgroundFilename.toLowerCase());
        if (bgRaw) {
          coverUrl = URL.createObjectURL(new Blob([bgRaw]));
        }
      }
      onPlayOsu(diff, audioBuffer, coverUrl);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const launchSekaiLocal = async () => {
    if (!chartFile || !audioFile) {
      setError('請同時選擇譜面檔 (.sus / .json) 與音訊檔 (.mp3 / .ogg)');
      return;
    }
    try {
      setLoading(true);
      setError('');
      const text = await chartFile.text();
      const isJson = chartFile.name.toLowerCase().endsWith('.json');
      let parsed: ParsedSekaiChart;
      if (isJson) {
        let jsonData: Parameters<typeof parseSonolusLevelData>[0];
        try {
          jsonData = JSON.parse(text) as Parameters<typeof parseSonolusLevelData>[0];
        } catch {
          throw new Error('JSON 譜面檔案格式不正確，請確認檔案是否為有效的 Sonolus LevelData JSON');
        }
        parsed = parseSonolusLevelData(jsonData);
      } else {
        parsed = parseSusChart(text);
      }
      const audioBufRaw = await audioFile.arrayBuffer();
      const audioBuffer = await rhythmAudio.decodeAudio(audioBufRaw.slice(0));
      const baseTitle = chartFile.name.replace(/\.(sus|json)$/i, '');
      const persistCover = sekaiBgFile ? await blobToPersistableDataUrl(sekaiBgFile) : sekaiBgUrl;

      try {
        const songKey = `sekai_local_${baseTitle.toLowerCase().replace(/\W+/g, '_')}`;
        const audioKey = `audio_${songKey}`;
        await saveLocalAudioBlob(audioKey, audioBufRaw, audioFile.type || 'audio/mpeg');
        const rec: LocalChartRecord = {
          id: `${songKey}_${Date.now()}`,
          songKey,
          source: 'imported',
          engine: 'sekai',
          title: baseTitle,
          artist: '本地匯入譜面',
          difficultyLabel: 'IMPORTED',
          rating: Math.max(10, Math.min(36, Math.round(parsed.notes.length / Math.max(1, audioBuffer.duration) * 3.2))),
          bpm: parsed.bpm || 120,
          coverUrl: persistCover,
          durationMs: parsed.durationMs,
          audioKey,
          format: isJson ? 'sonolus_raw' : 'sus_raw',
          rawText: text,
          createdAt: Date.now(),
        };
        await saveLocalChartRecord(rec);
        onSavedToLocal?.([rec]);
      } catch {
        // ignore IDB error
      }

      onPlaySekai(parsed, audioBuffer, baseTitle, '本地匯入譜面', 'CUSTOM', persistCover || sekaiBgUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const surfaceElevated = skinUi?.surfaceElevated || '#0B0F17';
  const surfaceBg = skinUi?.surfaceBg || 'rgba(255,255,255,0.04)';
  const borderColor = skinUi?.borderColor || 'rgba(255,255,255,0.1)';
  const accentPrimary = skinUi?.accentPrimary || '#2DD4BF';
  const accentOnPrimary = skinUi?.accentOnPrimary || '#042F2E';
  const accentSecondary = skinUi?.accentSecondary || '#F472B6';
  const cardRadius = skinUi?.radiusCard || '24px';
  const btnRadius = skinUi?.radiusButton || '12px';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div
        style={{
          backgroundColor: surfaceElevated,
          borderColor,
          borderRadius: cardRadius,
        }}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto my-auto border p-4 sm:p-6 pb-safe space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-white">匯入歌曲與本地譜面</h3>
            <p className="text-xs text-slate-400">
              匯入歌曲與背景圖即可手動編譜，或由系統自動分析音軌節拍生成
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          className="grid grid-cols-3 gap-1 p-1 border"
          style={{
            backgroundColor: surfaceBg,
            borderColor,
            borderRadius: btnRadius,
          }}
        >
          {(
            [
              ['custom', '自選歌曲製譜'],
              ['osz', 'osu! (.osz)'],
              ['sekai', 'SEKAI (.sus)'],
            ] as const
          ).map(([id, label]) => {
            const active = mode === id;
            const bg = active ? (id === 'osz' ? accentSecondary : accentPrimary) : 'transparent';
            const fg = active ? (id === 'osz' ? '#FFFFFF' : accentOnPrimary) : '#94A3B8';
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setError('');
                }}
                style={{
                  backgroundColor: bg,
                  color: fg,
                  borderRadius: `calc(${btnRadius} - 2px)`,
                }}
                className="h-9 text-xs font-bold transition-colors whitespace-nowrap"
              >
                {label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2.5">
            {error}
          </div>
        )}

        {mode === 'custom' && (
          <div className="space-y-3.5">
            {/* Audio + Background Pickers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label
                style={{ backgroundColor: surfaceBg, borderColor, borderRadius: btnRadius }}
                className="flex items-center gap-3 border px-3.5 py-3 cursor-pointer hover:bg-white/[0.08] transition-colors"
              >
                <FileAudio className="w-5 h-5 shrink-0" style={{ color: accentPrimary }} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {customAudioFile ? customAudioFile.name : '選擇歌曲音訊檔 *'}
                  </div>
                  <div className="text-[11px] text-slate-400">MP3 / OGG / WAV / M4A</div>
                </div>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => handlePickCustomAudio(e.target.files?.[0] || null)}
                />
              </label>

              <label
                style={{ backgroundColor: surfaceBg, borderColor, borderRadius: btnRadius }}
                className="flex items-center gap-3 border px-3.5 py-3 cursor-pointer hover:bg-white/[0.08] transition-colors"
              >
                {customBgUrl ? (
                  <img
                    src={customBgUrl}
                    alt="背景預覽"
                    className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/15"
                  />
                ) : (
                  <ImageIcon className="w-5 h-5 shrink-0" style={{ color: accentSecondary }} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {customBgFile ? customBgFile.name : '選擇背景圖（選填）'}
                  </div>
                  <div className="text-[11px] text-slate-400">遊玩與製譜舞台背景</div>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePickBgFile(e.target.files?.[0] || null, 'custom')}
                />
              </label>
            </div>

            {/* Song Info */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400">曲目名稱</label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="輸入歌名"
                  style={{ borderColor, borderRadius: btnRadius }}
                  className="mt-1 w-full h-9 px-3 bg-black/40 border text-xs text-white placeholder:text-slate-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">歌手 / 作者</label>
                <input
                  type="text"
                  value={customArtist}
                  onChange={(e) => setCustomArtist(e.target.value)}
                  placeholder="輸入歌手名稱"
                  style={{ borderColor, borderRadius: btnRadius }}
                  className="mt-1 w-full h-9 px-3 bg-black/40 border text-xs text-white placeholder:text-slate-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Engine Selection */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-semibold text-slate-300">遊玩玩法模式</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCustomEngine('sekai')}
                  style={
                    customEngine === 'sekai'
                      ? { backgroundColor: accentPrimary, color: accentOnPrimary }
                      : undefined
                  }
                  className={`h-8 px-3 rounded-lg text-xs font-bold transition-colors ${
                    customEngine === 'sekai' ? '' : 'bg-white/[0.06] text-slate-300'
                  }`}
                >
                  世界企劃 SEKAI
                </button>
                <button
                  type="button"
                  onClick={() => setCustomEngine('osu')}
                  style={
                    customEngine === 'osu'
                      ? { backgroundColor: accentSecondary, color: '#FFFFFF' }
                      : undefined
                  }
                  className={`h-8 px-3 rounded-lg text-xs font-bold transition-colors ${
                    customEngine === 'osu' ? '' : 'bg-white/[0.06] text-slate-300'
                  }`}
                >
                  osu! 標準模式
                </button>
              </div>
            </div>

            {/* Option A: Auto Beat-Analysis Generation */}
            <div
              style={{ backgroundColor: surfaceBg, borderColor, borderRadius: btnRadius }}
              className="border p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5" style={{ color: accentPrimary }} />
                  自動生成譜面（分析音軌節拍與重音）
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['easy', 'EASY'],
                    ['normal', 'NORMAL'],
                    ['hard', 'HARD'],
                    ['expert', 'EXPERT'],
                  ] as const
                ).map(([dKey, dLabel]) => (
                  <button
                    key={dKey}
                    type="button"
                    onClick={() => setAutoDiff(dKey)}
                    style={
                      autoDiff === dKey
                        ? {
                            backgroundColor: `${accentPrimary}28`,
                            borderColor: accentPrimary,
                            color: '#FFFFFF',
                          }
                        : undefined
                    }
                    className={`h-8 rounded-lg border text-[11px] font-bold transition-colors ${
                      autoDiff === dKey
                        ? ''
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {dLabel}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={loading || !customAudioFile}
                  onClick={() => void handleAutoPlay()}
                  style={{
                    backgroundColor: accentPrimary,
                    color: accentOnPrimary,
                    borderRadius: btnRadius,
                  }}
                  className="native-tap h-10 disabled:opacity-45 text-xs font-black flex items-center justify-center gap-1.5"
                >
                  {loading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  生成 {autoDiff.toUpperCase()} 並開打
                </button>
                <button
                  type="button"
                  disabled={loading || !customAudioFile}
                  onClick={() => void handleOpenInEditor(true)}
                  style={{ borderRadius: btnRadius, borderColor }}
                  className="native-tap h-10 bg-white/[0.08] hover:bg-white/[0.14] border disabled:opacity-45 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                >
                  <Wand2 className="w-3.5 h-3.5" style={{ color: accentPrimary }} />
                  生譜後進編輯器微調
                </button>
              </div>
              <button
                type="button"
                disabled={loading || !customAudioFile}
                onClick={() => void handleAutoGenerateAllToLibrary()}
                style={{
                  borderRadius: btnRadius,
                  borderColor: `${accentPrimary}66`,
                  backgroundColor: `${accentPrimary}18`,
                }}
                className="native-tap w-full h-9 border disabled:opacity-45 text-xs font-bold text-white flex items-center justify-center gap-1.5 hover:brightness-110 transition-all"
              >
                <Wand2 className="w-3.5 h-3.5" style={{ color: accentPrimary }} />
                一鍵生成 4 種難度 (EASY~EXPERT) 並收錄至「匯入/自製」
              </button>
            </div>

            {/* Option B: Manual Chart Creation */}
            <button
              type="button"
              disabled={loading || !customAudioFile}
              onClick={() => void handleOpenInEditor(false)}
              style={{
                borderRadius: btnRadius,
                borderColor: `${accentSecondary}55`,
                backgroundColor: `${accentSecondary}16`,
              }}
              className="native-tap w-full h-11 border disabled:opacity-45 text-xs font-bold text-white flex items-center justify-center gap-2 hover:brightness-110 transition-all"
            >
              <PenTool className="w-4 h-4" style={{ color: accentSecondary }} />
              自己從頭創作譜面（開啟即時錄製編輯器）
            </button>

            {analyzingMsg && (
              <div className="text-center text-xs text-slate-300 flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: accentPrimary }} />
                {analyzingMsg}
              </div>
            )}
          </div>
        )}

        {mode === 'osz' && (
          <div className="space-y-3">
            <label
              style={{ borderColor }}
              className="flex flex-col items-center justify-center gap-2 border border-dashed rounded-2xl p-6 cursor-pointer hover:border-pink-400/60 transition-colors"
            >
              <Upload className="w-6 h-6" style={{ color: accentSecondary }} />
              <span className="text-sm font-medium text-slate-200">選擇裝置內的 .osz 壓縮檔</span>
              <span className="text-xs text-slate-400">支援直接解壓遊玩內含全部難度與背景圖</span>
              <input
                type="file"
                accept=".osz,.zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleOszPick(f);
                }}
              />
            </label>

            {oszDiffs.length > 0 && (
              <div className="max-h-48 overflow-y-auto space-y-2">
                {oszDiffs.map((d) => (
                  <button
                    key={d.name}
                    type="button"
                    disabled={loading}
                    onClick={() => void launchOszDiff(d.parsed)}
                    className="w-full text-left px-4 py-3 rounded-xl bg-white/5 hover:bg-pink-500/20 border border-white/10 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {d.parsed.version}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        AR {d.parsed.ar} · CS {d.parsed.cs} · {d.parsed.hitObjects.length} 物件
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-pink-400 shrink-0">遊玩</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {mode === 'sekai' && (
          <div className="space-y-3">
            <label
              style={{ borderColor, borderRadius: btnRadius }}
              className="flex items-center gap-3 border px-4 py-3 cursor-pointer hover:bg-white/[0.05]"
            >
              <FileText className="w-5 h-5 shrink-0" style={{ color: accentPrimary }} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white truncate">
                  {chartFile ? chartFile.name : '選擇譜面檔 (.sus 或 Sonolus .json)'}
                </div>
              </div>
              <input
                type="file"
                accept=".sus,.json"
                className="hidden"
                onChange={(e) => setChartFile(e.target.files?.[0] || null)}
              />
            </label>

            <label
              style={{ borderColor, borderRadius: btnRadius }}
              className="flex items-center gap-3 border px-4 py-3 cursor-pointer hover:bg-white/[0.05]"
            >
              <FileAudio className="w-5 h-5 shrink-0" style={{ color: accentPrimary }} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white truncate">
                  {audioFile ? audioFile.name : '選擇對應歌曲音訊 (.mp3 / .ogg / .wav)'}
                </div>
              </div>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
              />
            </label>

            <label
              style={{ borderColor, borderRadius: btnRadius }}
              className="flex items-center gap-3 border px-4 py-3 cursor-pointer hover:bg-white/[0.05]"
            >
              {sekaiBgUrl ? (
                <img
                  src={sekaiBgUrl}
                  alt="背景"
                  className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/15"
                />
              ) : (
                <ImageIcon className="w-5 h-5 shrink-0" style={{ color: accentSecondary }} />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white truncate">
                  {sekaiBgUrl ? '已選擇自訂背景圖' : '選擇背景圖片（選填）'}
                </div>
              </div>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handlePickBgFile(e.target.files?.[0] || null, 'sekai')}
              />
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => void launchSekaiLocal()}
              style={{
                backgroundColor: accentPrimary,
                color: accentOnPrimary,
                borderRadius: btnRadius,
              }}
              className="w-full h-12 disabled:opacity-50 font-bold transition-opacity hover:opacity-90"
            >
              {loading ? '載入中...' : '開始世界企劃譜面'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
