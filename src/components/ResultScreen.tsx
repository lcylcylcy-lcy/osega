import React from 'react';
import { RotateCcw, ArrowLeft } from 'lucide-react';
import type { PlayResult, SkinUiTheme } from '../types/rhythm';
import { computeClearTier, tierLabel } from '../utils/clearRecords';
import { CoverImage } from './CoverImage';
import { DifficultyDiamonds } from './DifficultyDiamonds';

interface ResultScreenProps {
  result: PlayResult;
  skinUi?: SkinUiTheme;
  onRetry: () => void;
  onBack: () => void;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({
  result,
  skinUi,
  onRetry,
  onBack,
}) => {
  const isSekai = result.engine === 'sekai';
  const isTaiko = result.engine === 'taiko';
  const clearTier = computeClearTier(result);
  const clearText = tierLabel(clearTier);

  const gradeColor =
    result.grade === 'SS' || result.grade === 'S'
      ? 'text-amber-300'
      : result.grade === 'A'
        ? isTaiko
          ? 'text-red-400'
          : isSekai
            ? 'text-teal-300'
            : 'text-pink-400'
        : result.grade === 'B'
          ? 'text-sky-300'
          : 'text-slate-300';

  const bgGradient = skinUi?.bgGradient || '#080A10';
  const cardBg = skinUi?.surfaceElevated || '#111521';
  const borderColor = skinUi?.borderColor || 'rgba(255,255,255,0.1)';
  const accentPrimary = isTaiko
    ? '#EF4444'
    : skinUi?.accentPrimary || (isSekai ? '#14B8A6' : '#EC4899');
  const accentOnPrimary = isTaiko
    ? '#FFFFFF'
    : skinUi?.accentOnPrimary || (isSekai ? '#042F2E' : '#FFFFFF');
  const cardRadius = skinUi?.radiusCard || '24px';
  const btnRadius = skinUi?.radiusButton || '12px';

  return (
    <div
      className="fixed-app-screen z-50 flex items-center justify-center p-2.5 sm:p-6 pt-safe pb-safe px-safe overflow-hidden"
      style={{ background: bgGradient }}
    >
      <div
        className="w-full max-w-lg max-h-[calc(var(--app-height,100dvh)-1.25rem)] flex flex-col border overflow-hidden shadow-2xl backdrop-blur-xl"
        style={{
          backgroundColor: cardBg,
          borderColor,
          borderRadius: cardRadius,
        }}
      >
        {/* Top song banner */}
        <div className="relative h-22 compact-landscape:h-14 sm:h-34 shrink-0 overflow-hidden">
          <CoverImage
            src={result.coverUrl}
            alt={result.title}
            proxy={isSekai}
            className="w-full h-full object-cover opacity-55"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(to top, ${cardBg} 6%, rgba(8,10,16,0.55) 55%, transparent 100%)`,
            }}
          />
          <div className="absolute bottom-2.5 left-3.5 right-3.5 sm:bottom-4 sm:left-5 sm:right-5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                {isTaiko ? '太鼓達人 Taiko' : isSekai ? '世界企劃 SEKAI' : 'osu! 標準模式'} · {result.difficulty}
              </p>
              <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5 min-w-0">
                <h2 className="font-display text-base sm:text-2xl compact-landscape:text-sm font-bold text-white truncate">
                  {result.title}
                </h2>
                {clearTier !== 'none' && <DifficultyDiamonds tiers={[clearTier]} size="md" />}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate compact-landscape:hidden">
                {result.artist}
              </p>
            </div>
            <div className="flex flex-col items-end shrink-0">
              {clearText && (
                <span
                  className={`font-display text-[9px] sm:text-xs font-extrabold tracking-widest px-2 py-0.5 rounded-full mb-0.5 border ${
                    clearTier === 'ap'
                      ? 'bg-gradient-to-r from-cyan-400/20 via-white/15 to-pink-400/20 text-cyan-200 border-cyan-300/60'
                      : clearTier === 'fc'
                        ? 'bg-pink-400/20 text-[#F472B6] border-[#F472B6]/60'
                        : 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                  }`}
                >
                  {clearText}
                </span>
              )}
              <div className={`font-display text-3xl sm:text-5xl compact-landscape:text-2xl font-extrabold leading-none ${gradeColor}`}>
                {result.grade}
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Score & Judgement Breakdown */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 compact-landscape:p-3 space-y-3 sm:space-y-4">
          <div className="flex items-baseline justify-between gap-2 border-b border-white/10 pb-3">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs text-slate-400">
                {result.cleared ? '通關成績' : '挑戰失敗'}
                {result.autoPlay ? ' · 自動演示' : ''}
              </div>
              <div className="font-mono-num text-2xl sm:text-4xl font-bold text-white mt-0.5 truncate">
                {result.score.toLocaleString()}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] sm:text-xs text-slate-400">準確率 · 最大連擊</div>
              <div className="font-mono-num text-base sm:text-xl font-semibold text-slate-100 mt-0.5">
                {result.accuracy.toFixed(2)}% · {result.maxCombo}x
              </div>
            </div>
          </div>

          {/* Judgement breakdown */}
          {isTaiko ? (
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2 text-center">
              <StatCell label="良" value={result.perfect} color="text-amber-300" />
              <StatCell label="可" value={result.great} color="text-slate-100" />
              <StatCell label="連打" value={result.good} color="text-orange-300" />
              <StatCell label="不可" value={result.miss} color="text-rose-400" />
            </div>
          ) : isSekai ? (
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2 text-center">
              <StatCell
                label="PERFECT"
                value={result.perfect}
                color="bg-gradient-to-b from-white via-cyan-300 to-pink-400 bg-clip-text text-transparent"
              />
              <StatCell label="GREAT" value={result.great} color="text-[#F472B6]" />
              <StatCell label="GOOD" value={result.good} color="text-sky-300" />
              <StatCell label="BAD" value={result.bad} color="text-slate-300" />
              <StatCell label="MISS" value={result.miss} color="text-rose-400" />
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2 text-center">
              <StatCell label="300" value={result.perfect} color="text-sky-300" />
              <StatCell label="100" value={result.great} color="text-emerald-300" />
              <StatCell label="50" value={result.good} color="text-amber-300" />
              <StatCell label="MISS" value={result.miss} color="text-rose-400" />
            </div>
          )}

          {/* Coin Reward Banner */}
          <div className="flex items-center justify-between gap-2 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3.5 py-2 text-[11px] sm:text-xs">
            <span className="text-amber-200 font-medium truncate">
              {result.autoPlay ? '自動演示模式不計入獎勵' : '結算獎勵（可用於購買皮膚）'}
            </span>
            <span className="font-mono-num font-bold text-amber-300 text-xs sm:text-sm shrink-0">
              {result.autoPlay ? '+0 金幣' : `+${result.coinsEarned ?? 0} 金幣`}
            </span>
          </div>
        </div>

        {/* Pinned Actions Footer */}
        <div className="px-3.5 sm:px-6 pb-3.5 sm:pb-5 pt-2.5 border-t border-white/10 shrink-0 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onBack}
            style={{ borderRadius: btnRadius }}
            className="native-tap h-11 sm:h-12 bg-white/10 hover:bg-white/15 text-slate-100 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            返回曲庫
          </button>
          <button
            type="button"
            onClick={onRetry}
            style={{
              borderRadius: btnRadius,
              backgroundColor: accentPrimary,
              color: accentOnPrimary,
            }}
            className="native-tap h-11 sm:h-12 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            再玩一次
          </button>
        </div>
      </div>
    </div>
  );
};

const StatCell: React.FC<{ label: string; value: number; color: string }> = ({
  label,
  value,
  color,
}) => (
  <div className="bg-white/[0.04] border border-white/5 rounded-xl py-2 px-1 min-w-0">
    <div className={`text-[10px] sm:text-[11px] font-semibold truncate ${color}`}>{label}</div>
    <div className="font-mono-num text-sm sm:text-lg font-bold text-white mt-0.5 truncate">
      {value}
    </div>
  </div>
);
