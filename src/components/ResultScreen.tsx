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
  const clearTier = computeClearTier(result);
  const clearText = tierLabel(clearTier);

  const gradeColor =
    result.grade === 'SS' || result.grade === 'S'
      ? 'text-amber-300'
      : result.grade === 'A'
        ? isSekai
          ? 'text-teal-300'
          : 'text-pink-400'
        : result.grade === 'B'
          ? 'text-sky-300'
          : 'text-slate-300';

  const bgGradient = skinUi?.bgGradient || '#080A10';
  const cardBg = skinUi?.surfaceElevated || '#111521';
  const borderColor = skinUi?.borderColor || 'rgba(255,255,255,0.1)';
  const accentPrimary = skinUi?.accentPrimary || (isSekai ? '#14B8A6' : '#EC4899');
  const accentOnPrimary = skinUi?.accentOnPrimary || (isSekai ? '#042F2E' : '#FFFFFF');
  const cardRadius = skinUi?.radiusCard || '24px';
  const btnRadius = skinUi?.radiusButton || '12px';

  return (
    <div
      className="fixed-app-screen z-50 flex flex-col items-center p-3 sm:p-6 overflow-y-auto px-safe"
      style={{ background: bgGradient }}
    >
      <div
        className="my-auto w-full max-w-lg border overflow-hidden shadow-2xl shrink-0 backdrop-blur-xl"
        style={{
          backgroundColor: cardBg,
          borderColor,
          borderRadius: cardRadius,
        }}
      >
        {/* Top song banner */}
        <div className="relative h-28 sm:h-40 overflow-hidden">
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
          <div className="absolute bottom-3 left-4 right-4 sm:bottom-4 sm:left-5 sm:right-5 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-slate-300 truncate">
                {isSekai ? '世界企劃 SEKAI' : 'osu! 標準模式'} · {result.difficulty}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <h2 className="font-display text-lg sm:text-2xl font-bold text-white truncate">
                  {result.title}
                </h2>
                {clearTier !== 'none' && <DifficultyDiamonds tiers={[clearTier]} size="md" />}
              </div>
              <p className="text-xs text-slate-400 truncate">{result.artist}</p>
            </div>
            <div className="flex flex-col items-end shrink-0">
              {clearText && (
                <span
                  className={`font-display text-[10px] sm:text-xs font-extrabold tracking-widest px-2.5 py-0.5 rounded-full mb-1 border ${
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
              <div className={`font-display text-4xl sm:text-6xl font-extrabold leading-none ${gradeColor}`}>
                {result.grade}
              </div>
            </div>
          </div>
        </div>

        {/* Score & Accuracy */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div className="flex items-baseline justify-between border-b border-white/10 pb-4">
            <div>
              <div className="text-xs text-slate-400">
                {result.cleared ? '通關成績' : '挑戰失敗'}
                {result.autoPlay ? ' · 自動演示' : ''}
              </div>
              <div className="font-mono-num text-3xl sm:text-4xl font-bold text-white mt-0.5">
                {result.score.toLocaleString()}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">準確率 · 最大連擊</div>
              <div className="font-mono-num text-lg sm:text-xl font-semibold text-slate-100 mt-0.5">
                {result.accuracy.toFixed(2)}% · {result.maxCombo}x
              </div>
            </div>
          </div>

          {/* Judgement breakdown */}
          {isSekai ? (
            <div className="grid grid-cols-5 gap-2 text-center">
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
            <div className="grid grid-cols-4 gap-2 text-center">
              <StatCell label="300" value={result.perfect} color="text-sky-300" />
              <StatCell label="100" value={result.great} color="text-emerald-300" />
              <StatCell label="50" value={result.good} color="text-amber-300" />
              <StatCell label="MISS" value={result.miss} color="text-rose-400" />
            </div>
          )}

          {/* Coin Reward Banner */}
          <div className="flex items-center justify-between bg-amber-500/10 border border-amber-400/25 rounded-xl px-4 py-2.5 text-xs">
            <span className="text-amber-200 font-medium">
              {result.autoPlay ? '自動演示模式不計入獎勵' : '本局結算獎勵（可於皮膚商店購買造型）'}
            </span>
            <span className="font-mono-num font-bold text-amber-300 text-sm">
              {result.autoPlay ? '+0 金幣' : `+${result.coinsEarned ?? 0} 金幣`}
            </span>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={onBack}
              style={{ borderRadius: btnRadius }}
              className="h-12 bg-white/10 hover:bg-white/15 text-slate-100 font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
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
              className="h-12 font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              再玩一次
            </button>
          </div>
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
  <div className="bg-white/[0.04] border border-white/5 rounded-xl py-2.5 px-1">
    <div className={`text-[11px] font-semibold ${color}`}>{label}</div>
    <div className="font-mono-num text-base sm:text-lg font-bold text-white mt-0.5">
      {value}
    </div>
  </div>
);
