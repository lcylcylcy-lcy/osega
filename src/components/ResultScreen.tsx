import React from 'react';
import { RotateCcw, ArrowLeft } from 'lucide-react';
import type { PlayResult } from '../types/rhythm';
import { CoverImage } from './CoverImage';

interface ResultScreenProps {
  result: PlayResult;
  onRetry: () => void;
  onBack: () => void;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({
  result,
  onRetry,
  onBack,
}) => {
  const isSekai = result.engine === 'sekai';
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

  return (
    <div className="fixed-app-screen z-50 bg-[#080A10] flex flex-col items-center p-3 sm:p-6 overflow-y-auto px-safe">
      <div className="my-auto w-full max-w-lg bg-[#111521] border border-white/10 rounded-3xl overflow-hidden shadow-2xl shrink-0">
        {/* Top song banner */}
        <div className="relative h-28 sm:h-40 overflow-hidden">
          <CoverImage
            src={result.coverUrl}
            alt={result.title}
            proxy={isSekai}
            className="w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111521] via-[#111521]/60 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 sm:bottom-4 sm:left-5 sm:right-5 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-slate-300 truncate">
                {isSekai ? '世界企劃 SEKAI' : 'osu! 標準模式'} · {result.difficulty}
              </p>
              <h2 className="font-display text-lg sm:text-2xl font-bold text-white truncate">
                {result.title}
              </h2>
              <p className="text-xs text-slate-400 truncate">{result.artist}</p>
            </div>
            <div className={`font-display text-4xl sm:text-6xl font-extrabold leading-none shrink-0 ${gradeColor}`}>
              {result.grade}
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
              <StatCell label="PERFECT" value={result.perfect} color="text-teal-300" />
              <StatCell label="GREAT" value={result.great} color="text-pink-400" />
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
              className="h-12 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              返回曲庫
            </button>
            <button
              type="button"
              onClick={onRetry}
              className={`h-12 rounded-xl font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                isSekai
                  ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                  : 'bg-pink-500 hover:bg-pink-400 text-white'
              }`}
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
