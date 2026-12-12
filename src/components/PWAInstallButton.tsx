import React, { useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/35 text-xs font-semibold text-teal-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">安裝 Osega</span>
        <span className="sm:hidden">安裝</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/35 text-xs font-semibold text-teal-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <PlusSquare className="w-3.5 h-3.5" />
          <span>加入主畫面</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto px-safe">
            <div className="w-full max-w-sm rounded-3xl bg-[#121726] border border-white/15 p-5 shadow-2xl my-auto max-h-[92dvh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={`${import.meta.env.BASE_URL}apple-touch-icon.png`}
                    alt="Osega"
                    className="w-12 h-12 rounded-2xl border border-white/15 shadow-md"
                  />
                  <div>
                    <h3 className="font-display text-base font-bold text-white">加入 iOS 主畫面</h3>
                    <p className="text-xs text-slate-400">預設名稱：Osega（全螢幕遊玩）</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
                  aria-label="關閉"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5 bg-white/[0.04] rounded-xl p-2.5">
                  <span className="w-5 h-5 rounded-full bg-teal-500/20 text-teal-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span className="flex items-center flex-wrap gap-1">
                    點擊 Safari 工具列的
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-sky-300 font-semibold">
                      <Share className="w-3.5 h-3.5" /> 分享
                    </span>
                    按鈕
                  </span>
                </li>
                <li className="flex items-start gap-2.5 bg-white/[0.04] rounded-xl p-2.5">
                  <span className="w-5 h-5 rounded-full bg-teal-500/20 text-teal-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    往下滑動選單並選擇 <strong className="text-white">「加入主畫面」</strong>
                  </span>
                </li>
                <li className="flex items-start gap-2.5 bg-white/[0.04] rounded-xl p-2.5">
                  <span className="w-5 h-5 rounded-full bg-teal-500/20 text-teal-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    確認名稱為 <strong className="text-teal-300">Osega</strong> 後點擊右上角「新增」
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-11 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                知道了
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
