import React, { useState } from 'react';
import JSZip from 'jszip';
import { Upload, X, FileAudio, FileText } from 'lucide-react';
import type { ParsedOsuBeatmap, ParsedSekaiChart } from '../types/rhythm';
import { parseOsuBeatmap } from '../utils/osuParser';
import { parseSonolusLevelData, parseSusChart } from '../utils/sonolusParser';
import { rhythmAudio } from '../utils/soundFx';

interface LocalImportModalProps {
  onClose: () => void;
  onPlayOsu: (beatmap: ParsedOsuBeatmap, audioBuffer: AudioBuffer, coverUrl: string) => void;
  onPlaySekai: (
    chart: ParsedSekaiChart,
    audioBuffer: AudioBuffer,
    title: string,
    artist: string,
    difficulty: string
  ) => void;
}

export const LocalImportModal: React.FC<LocalImportModalProps> = ({
  onClose,
  onPlayOsu,
  onPlaySekai,
}) => {
  const [mode, setMode] = useState<'osz' | 'sekai'>('osz');
  const [oszDiffs, setOszDiffs] = useState<{ name: string; parsed: ParsedOsuBeatmap }[]>([]);
  const [oszFiles, setOszFiles] = useState<Map<string, ArrayBuffer> | null>(null);
  const [chartFile, setChartFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleOszPick = async (file: File) => {
    try {
      setLoading(true);
      setError('');
      const buf = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const fileMap = new Map<string, ArrayBuffer>();
      const diffs: { name: string; parsed: ParsedOsuBeatmap }[] = [];

      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const arrBuf = await entry.async('arraybuffer');
        fileMap.set(entry.name.toLowerCase(), arrBuf);
        if (entry.name.toLowerCase().endsWith('.osu')) {
          const text = new TextDecoder('utf-8').decode(arrBuf);
          diffs.push({ name: entry.name, parsed: parseOsuBeatmap(text) });
        }
      }

      if (diffs.length === 0) {
        throw new Error('壓縮檔內沒有找到 .osu 譜面檔案');
      }
      setOszFiles(fileMap);
      setOszDiffs(diffs);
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
      const audioBuffer = await rhythmAudio.decodeAudio(audioBufRaw);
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
      let parsed: ParsedSekaiChart;
      if (chartFile.name.toLowerCase().endsWith('.json')) {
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
      const audioBuffer = await rhythmAudio.decodeAudio(audioBufRaw);
      const baseTitle = chartFile.name.replace(/\.(sus|json)$/i, '');
      onPlaySekai(parsed, audioBuffer, baseTitle, '本地匯入譜面', 'CUSTOM');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto my-auto bg-[#111521] border border-white/10 rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 pb-safe space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-white">匯入本地譜面</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-xl">
          <button
            type="button"
            onClick={() => setMode('osz')}
            className={`h-10 rounded-lg text-sm font-medium transition-colors ${
              mode === 'osz' ? 'bg-pink-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            osu! (.osz)
          </button>
          <button
            type="button"
            onClick={() => setMode('sekai')}
            className={`h-10 rounded-lg text-sm font-medium transition-colors ${
              mode === 'sekai' ? 'bg-teal-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            SEKAI (.sus / .json)
          </button>
        </div>

        {error && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2.5">
            {error}
          </div>
        )}

        {mode === 'osz' ? (
          <div className="space-y-3">
            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-white/20 rounded-2xl p-6 cursor-pointer hover:border-pink-400/60 transition-colors">
              <Upload className="w-6 h-6 text-pink-400" />
              <span className="text-sm font-medium text-slate-200">選擇手機內的 .osz 壓縮檔</span>
              <span className="text-xs text-slate-400">支援直接解壓遊玩內含全部難度</span>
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
        ) : (
          <div className="space-y-3">
            <label className="flex items-center gap-3 border border-white/15 rounded-xl px-4 py-3 cursor-pointer hover:border-teal-400/50">
              <FileText className="w-5 h-5 text-teal-400 shrink-0" />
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

            <label className="flex items-center gap-3 border border-white/15 rounded-xl px-4 py-3 cursor-pointer hover:border-teal-400/50">
              <FileAudio className="w-5 h-5 text-teal-400 shrink-0" />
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

            <button
              type="button"
              disabled={loading}
              onClick={() => void launchSekaiLocal()}
              className="w-full h-12 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-semibold transition-colors"
            >
              {loading ? '載入中...' : '開始世界企劃譜面'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
