import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Volume2, X } from 'lucide-react';
import { rhythmAudio } from '../utils/soundFx';

interface OffsetCalibratorModalProps {
  currentOffsetMs: number;
  onApplyOffset: (offsetMs: number) => void;
  onClose: () => void;
}

const BEAT_INTERVAL_SEC = 0.5; // 120 BPM
const LEAD_IN_BEATS = 4;
const TARGET_TAPS = 8;

type Phase = 'idle' | 'running' | 'done';

export const OffsetCalibratorModal: React.FC<OffsetCalibratorModalProps> = ({
  currentOffsetMs,
  onApplyOffset,
  onClose,
}) => {
  const [phase, setPhase] = useState<Phase>('idle');
  const [currentBeatIdx, setCurrentBeatIdx] = useState(-1);
  const [tapDeltas, setTapDeltas] = useState<number[]>([]);
  const [pulseBeat, setPulseBeat] = useState(0);
  const [recommendedOffset, setRecommendedOffset] = useState<number | null>(null);

  const startCtxTimeRef = useRef<number>(0);
  const schedulerTimerRef = useRef<number | null>(null);
  const lastScheduledBeatRef = useRef<number>(-1);
  const rafRef = useRef<number>(0);
  const tapDeltasRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>('idle');
  phaseRef.current = phase;

  const stopMetronome = useCallback(() => {
    if (schedulerTimerRef.current !== null) {
      window.clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopMetronome();
    };
  }, [stopMetronome]);

  const finishCalibration = useCallback(
    (deltas: number[]) => {
      stopMetronome();
      if (deltas.length === 0) {
        setRecommendedOffset(0);
        setPhase('done');
        return;
      }
      // Trim single worst outlier if >= 5 taps for cleaner mean
      const sorted = [...deltas].sort((a, b) => a - b);
      const trimmed = sorted.length >= 5 ? sorted.slice(1, sorted.length - 1) : sorted;
      const meanDelta = trimmed.reduce((sum, v) => sum + v, 0) / trimmed.length;
      // All engines compute songMs = liveRawMs - audioOffsetMs:
      // if user taps late (+meanDelta ms), positive offset delays judgement center to align.
      const offset = Math.max(-200, Math.min(200, Math.round(meanDelta)));
      setRecommendedOffset(offset);
      setPhase('done');
    },
    [stopMetronome]
  );

  const startCalibration = useCallback(() => {
    stopMetronome();
    const ctx = rhythmAudio.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    tapDeltasRef.current = [];
    setTapDeltas([]);
    setRecommendedOffset(null);
    setCurrentBeatIdx(-1);
    lastScheduledBeatRef.current = -1;

    const origin = ctx.currentTime + 0.14;
    startCtxTimeRef.current = origin;
    setPhase('running');

    const totalBeats = LEAD_IN_BEATS + TARGET_TAPS + 6;
    const scheduleAhead = () => {
      const now = ctx.currentTime;
      while (lastScheduledBeatRef.current + 1 < totalBeats) {
        const nextIdx = lastScheduledBeatRef.current + 1;
        const beatTime = origin + nextIdx * BEAT_INTERVAL_SEC;
        if (beatTime > now + 0.25) break;
        const isDownbeat = nextIdx % 4 === 0;
        rhythmAudio.playMetronomeClick(isDownbeat, Math.max(now + 0.005, beatTime));
        lastScheduledBeatRef.current = nextIdx;
      }
      if (
        phaseRef.current === 'running' &&
        now > origin + (LEAD_IN_BEATS + TARGET_TAPS + 1.5) * BEAT_INTERVAL_SEC
      ) {
        finishCalibration(tapDeltasRef.current);
      }
    };

    scheduleAhead();
    schedulerTimerRef.current = window.setInterval(scheduleAhead, 40);

    const tickVisual = () => {
      if (phaseRef.current !== 'running') return;
      const elapsed = ctx.currentTime - origin;
      if (elapsed >= 0) {
        const beatIdx = Math.floor(elapsed / BEAT_INTERVAL_SEC);
        const frac = (elapsed % BEAT_INTERVAL_SEC) / BEAT_INTERVAL_SEC;
        setCurrentBeatIdx(beatIdx);
        setPulseBeat(Math.max(0, 1 - frac * 3.2));
      }
      rafRef.current = requestAnimationFrame(tickVisual);
    };
    rafRef.current = requestAnimationFrame(tickVisual);
  }, [finishCalibration, stopMetronome]);

  const recordTap = useCallback(() => {
    if (phaseRef.current !== 'running') return;
    const ctx = rhythmAudio.ensureContext();
    const elapsed = ctx.currentTime - startCtxTimeRef.current;
    // Wait until near the end of lead-in beats before recording
    if (elapsed < (LEAD_IN_BEATS - 0.35) * BEAT_INTERVAL_SEC) return;

    const nearestBeat = Math.round(elapsed / BEAT_INTERVAL_SEC);
    const deltaMs = Math.round((elapsed - nearestBeat * BEAT_INTERVAL_SEC) * 1000);
    // Clamp absurd outliers (> 220ms) out of the average
    if (Math.abs(deltaMs) > 220) return;

    rhythmAudio.playTaikoDon(false);
    const next = [...tapDeltasRef.current, deltaMs];
    tapDeltasRef.current = next;
    setTapDeltas(next);

    if (next.length >= TARGET_TAPS) {
      finishCalibration(next);
    }
  }, [finishCalibration]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        stopMetronome();
        onClose();
        return;
      }
      if (phaseRef.current === 'running' && (e.code === 'Space' || e.code === 'KeyF' || e.code === 'KeyJ')) {
        e.preventDefault();
        recordTap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, recordTap, stopMetronome]);

  const isLeadIn = phase === 'running' && currentBeatIdx < LEAD_IN_BEATS;
  const meanTapDelta =
    tapDeltas.length > 0
      ? Math.round(tapDeltas.reduce((a, b) => a + b, 0) / tapDeltas.length)
      : 0;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#1A1311] border border-amber-400/25 p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Volume2 className="w-5 h-5 text-amber-400" />
              8 拍音訊延遲校準
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              目前設定：{currentOffsetMs > 0 ? `+${currentOffsetMs}` : currentOffsetMs} ms（範圍 -200 ~ +200 ms）
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopMetronome();
              onClose();
            }}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 flex items-center justify-center"
            aria-label="關閉校準視窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Beat Ring & Interactive Tap Area */}
        {phase === 'idle' && (
          <div className="space-y-3 text-center py-2">
            <p className="text-xs text-amber-100/80 leading-relaxed">
              按下開始後會先播放 <span className="font-bold text-amber-300">4 拍預備拍</span>，
              接著請跟著節拍器穩定點擊下方鼓面（或空白鍵 / F / J）連續 <span className="font-bold text-amber-300">8 拍</span>，
              系統會自動計算最適合你的延遲補償值。
            </p>
            <button
              type="button"
              onClick={startCalibration}
              className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-sm transition-colors"
            >
              開始 8 拍校準
            </button>
          </div>
        )}

        {phase === 'running' && (
          <div className="space-y-3">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                recordTap();
              }}
              onContextMenu={(e) => e.preventDefault()}
              className="relative w-full h-44 rounded-2xl border-2 border-amber-300/60 bg-gradient-to-b from-red-600/80 to-red-800/80 active:scale-[0.98] transition-transform flex flex-col items-center justify-center gap-2 touch-none select-none overflow-hidden"
            >
              <div
                className="w-24 h-24 rounded-full border-4 border-amber-200 flex items-center justify-center transition-transform duration-75"
                style={{
                  transform: `scale(${1 + pulseBeat * 0.22})`,
                  backgroundColor: `rgba(254, 243, 199, ${0.12 + pulseBeat * 0.35})`,
                }}
              >
                <span className="font-display text-3xl font-black text-white tabular-nums">
                  {isLeadIn
                    ? Math.max(1, LEAD_IN_BEATS - Math.max(0, currentBeatIdx))
                    : `${tapDeltas.length}/${TARGET_TAPS}`}
                </span>
              </div>
              <span className="text-xs font-bold text-amber-100">
                {isLeadIn ? '預備拍… 準備跟上節奏' : '請跟著節拍點擊此處！'}
              </span>
            </button>

            <div className="grid grid-cols-8 gap-1">
              {Array.from({ length: TARGET_TAPS }).map((_, i) => {
                const val = tapDeltas[i];
                const filled = val !== undefined;
                return (
                  <div
                    key={i}
                    className={`h-8 rounded-lg border text-[10px] font-mono-num flex items-center justify-center ${
                      filled
                        ? 'bg-amber-400/20 border-amber-300/60 text-amber-200 font-bold'
                        : 'bg-white/[0.04] border-white/10 text-slate-500'
                    }`}
                  >
                    {filled ? (val > 0 ? `+${val}` : val) : i + 1}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {phase === 'done' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-white/[0.05] border border-amber-300/30 p-3.5 text-center space-y-1">
              <div className="text-xs text-slate-400">
                平均敲擊誤差：{meanTapDelta > 0 ? `偏慢 +${meanTapDelta}` : meanTapDelta < 0 ? `偏早 ${meanTapDelta}` : '0'} ms
              </div>
              <div className="font-display text-3xl font-black text-amber-300 tabular-nums">
                {recommendedOffset !== null && recommendedOffset > 0
                  ? `+${recommendedOffset}`
                  : recommendedOffset ?? 0}{' '}
                ms
              </div>
              <div className="text-[11px] text-slate-400">建議套用之音訊延遲補償值</div>
            </div>

            <div className="grid grid-cols-8 gap-1">
              {tapDeltas.map((val, i) => (
                <div
                  key={i}
                  className="h-7 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-mono-num text-slate-200 flex items-center justify-center"
                >
                  {val > 0 ? `+${val}` : val}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={startCalibration}
                className="h-11 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 text-sm font-medium flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                重新測試
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyOffset(recommendedOffset ?? 0);
                  onClose();
                }}
                className="h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                套用補償
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
