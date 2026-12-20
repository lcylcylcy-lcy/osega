import React, { useMemo, useState } from 'react';
import { Check, Coins, Lock, Palette, Search, Sparkles, Star, X } from 'lucide-react';
import type { CustomSkinDoc, SkinTargetGame, SkinUiTheme } from '../types/rhythm';
import {
  getSkinTargetGameLabel,
  getSkinUiTheme,
  getTaikoSkinTheme,
  matchesSkinGameFilter,
  type NoteSkinConfig,
} from '../utils/skins';

export interface ManageableSkinEntry {
  skin: NoteSkinConfig | CustomSkinDoc;
  isCommunity: boolean;
  isCustom: boolean;
  owned: boolean;
}

interface SkinPickerModalProps {
  open: boolean;
  skins: ManageableSkinEntry[];
  activeSkinId: string;
  favoriteIds: string[];
  coins: number;
  skinUi: SkinUiTheme;
  onClose: () => void;
  onSelectOrBuy: (skin: NoteSkinConfig | CustomSkinDoc, isCommunity: boolean) => void;
  onToggleFavorite: (skinId: string) => void;
  onOpenWorkshop: (templateSkin?: NoteSkinConfig | CustomSkinDoc) => void;
  onGoToShop: () => void;
}

export const SkinPickerModal: React.FC<SkinPickerModalProps> = ({
  open,
  skins,
  activeSkinId,
  favoriteIds,
  coins,
  skinUi,
  onClose,
  onSelectOrBuy,
  onToggleFavorite,
  onOpenWorkshop,
  onGoToShop,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'owned' | 'favorites' | 'all'>('all');
  const [gameFilter, setGameFilter] = useState<'all' | SkinTargetGame>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = skins.filter((entry) => {
      if (filter === 'owned' && !entry.owned) return false;
      if (filter === 'favorites' && !favoriteIds.includes(entry.skin.id)) return false;
      if (!matchesSkinGameFilter(entry.skin, gameFilter)) return false;
      if (!q) return true;
      return (
        entry.skin.name.toLowerCase().includes(q) ||
        entry.skin.description.toLowerCase().includes(q) ||
        entry.skin.themeStyle.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const aAct = a.skin.id === activeSkinId ? 1 : 0;
      const bAct = b.skin.id === activeSkinId ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      const aFav = favoriteIds.includes(a.skin.id) ? 1 : 0;
      const bFav = favoriteIds.includes(b.skin.id) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      const aOwn = a.owned ? 1 : 0;
      const bOwn = b.owned ? 1 : 0;
      if (aOwn !== bOwn) return bOwn - aOwn;
      return a.skin.price - b.skin.price;
    });
  }, [skins, filter, gameFilter, favoriteIds, query, activeSkinId]);

  if (!open) return null;

  const activeEntry = skins.find((e) => e.skin.id === activeSkinId) || skins[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: skinUi.surfaceElevated,
          borderColor: skinUi.borderColor,
        }}
        className="w-full sm:max-w-2xl max-h-[88dvh] rounded-t-[24px] sm:rounded-[22px] border shadow-2xl flex flex-col overflow-hidden pb-safe"
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: skinUi.borderColor }}
        >
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-black text-white truncate">
              快速切換與管理皮膚
            </h2>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              目前使用：{activeEntry?.skin.name || 'SEKAI 經典青金'} · 金幣 {coins}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWorkshop();
              }}
              style={{
                backgroundColor: `${skinUi.accentPrimary}22`,
                borderColor: `${skinUi.accentPrimary}55`,
                color: skinUi.accentPrimary,
              }}
              className="native-tap h-9 px-3 rounded-[10px] border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Palette className="w-3.5 h-3.5" />
              自製
            </button>
            <button
              type="button"
              onClick={onClose}
              className="native-tap w-9 h-9 rounded-[10px] bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-slate-300"
              aria-label="關閉皮膚選單"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Ownership & Game Filter Tabs */}
        <div
          className="px-4 sm:px-5 py-2.5 border-b flex flex-col gap-2 shrink-0"
          style={{ borderColor: skinUi.borderColor }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋外觀名稱或風格"
                className="w-full h-9 pl-8 pr-8 rounded-[10px] bg-black/35 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                  aria-label="清除搜尋"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="ios-segmented flex items-center shrink-0">
              {(
                [
                  ['all', '全部'],
                  ['owned', '已擁有'],
                  ['favorites', `最愛 ${favoriteIds.length}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`ios-segment-btn h-7 px-2.5 text-[11px] whitespace-nowrap ${
                    filter === id ? 'ios-segment-btn-active' : ''
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="ios-segmented flex items-center">
            {(
              [
                ['all', '全遊戲'],
                ['sekai', 'SEKAI'],
                ['osu', 'osu!'],
                ['taiko', '太鼓'],
              ] as const
            ).map(([gid, label]) => (
              <button
                key={gid}
                type="button"
                onClick={() => setGameFilter(gid)}
                className={`ios-segment-btn flex-1 h-7 text-[11px] whitespace-nowrap ${
                  gameFilter === gid ? 'ios-segment-btn-active' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Skin Grid */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="text-sm text-slate-300 font-semibold">找不到符合的皮膚</div>
              <p className="text-xs text-slate-500">
                可切換至「全部」瀏覽更多造型，或點擊右上角自行手繪製作
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filtered.map(({ skin, isCommunity, isCustom, owned }) => {
                const isSelected = skin.id === activeSkinId;
                const isFav = favoriteIds.includes(skin.id);
                const cardUi = getSkinUiTheme(skin);

                return (
                  <div
                    key={skin.id}
                    style={{
                      background: cardUi.bgGradient,
                      borderColor: isSelected ? cardUi.accentPrimary : cardUi.borderColor,
                    }}
                    className={`rounded-[16px] border p-3 flex flex-col justify-between gap-2.5 transition-all ${
                      isSelected ? 'ring-1 ring-white/40 shadow-lg' : 'hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectOrBuy(skin, isCommunity)}
                        className="flex-1 min-w-0 text-left space-y-1"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-bold text-white truncate">
                            {skin.name}
                          </span>
                          {isSelected && (
                            <Check
                              className="w-4 h-4 shrink-0"
                              style={{ color: cardUi.accentPrimary }}
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-300/80 truncate">
                          {getSkinTargetGameLabel(skin.targetGame)} ·{' '}
                          {isCustom ? '玩家自製' : '官方精選'} ·{' '}
                          {skin.price === 0
                            ? '免費'
                            : owned
                              ? '已擁有'
                              : `${skin.price} 金幣`}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(skin.id)}
                        className="native-tap w-8 h-8 rounded-[9px] bg-black/35 hover:bg-black/55 flex items-center justify-center shrink-0"
                        aria-label={isFav ? '取消最愛' : '加入最愛'}
                        title={isFav ? '取消最愛' : '加入最愛'}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            isFav ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Mini Note Preview Strip */}
                    <button
                      type="button"
                      onClick={() => onSelectOrBuy(skin, isCommunity)}
                      className="w-full text-left space-y-2"
                    >
                      <div className="flex items-center gap-1.5 bg-black/45 border border-white/10 rounded-[10px] p-1.5">
                        <div className="flex-1 grid grid-cols-4 gap-1">
                          {(
                            [
                              ['tap', skin.sekai.tapFill, 'TAP'],
                              ['critical', skin.sekai.critFill, 'CRIT'],
                              ['flick', skin.sekai.flickFill, 'FLICK'],
                              ['slide', skin.sekai.slideFill, 'SLIDE'],
                            ] as const
                          ).map(([partKey, fill, label]) => {
                            const customSrc = skin.assets?.[partKey];
                            return (
                              <div key={partKey} className="flex flex-col items-center gap-0.5">
                                {customSrc ? (
                                  <img
                                    src={customSrc}
                                    alt={label}
                                    className="h-3.5 w-full object-contain"
                                  />
                                ) : (
                                  <span
                                    className="h-2.5 w-full border border-white/75"
                                    style={{
                                      backgroundColor: fill,
                                      borderRadius:
                                        skin.themeStyle === 'pixel'
                                          ? '2px'
                                          : skin.themeStyle === 'ocean'
                                            ? '999px'
                                            : skin.themeStyle === 'cyber' ||
                                                skin.themeStyle === 'gothic'
                                              ? '3px'
                                              : '5px',
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {(() => {
                          const tk = getTaikoSkinTheme(skin);
                          return (
                            <div className="flex items-center gap-1 pl-1.5 border-l border-white/10 shrink-0">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-[#F8F3E6]"
                                style={{ backgroundColor: tk.donColor }}
                                title="太鼓 咚"
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-[#F8F3E6]"
                                style={{ backgroundColor: tk.katColor }}
                                title="太鼓 咔"
                              />
                            </div>
                          );
                        })()}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-300/75 line-clamp-1">
                          {skin.description}
                        </span>
                        <span
                          style={
                            isSelected
                              ? {
                                  backgroundColor: cardUi.accentPrimary,
                                  color: cardUi.accentOnPrimary,
                                }
                              : undefined
                          }
                          className={`px-2.5 py-1 rounded-[8px] text-[11px] font-bold shrink-0 whitespace-nowrap flex items-center gap-1 ${
                            isSelected
                              ? ''
                              : owned
                                ? 'bg-white/15 text-white'
                                : coins >= skin.price
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-white/10 text-slate-400'
                          }`}
                        >
                          {isSelected ? (
                            '使用中'
                          ) : owned ? (
                            '立即套用'
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              {skin.price}
                            </>
                          )}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer quick link */}
        <div
          className="px-4 sm:px-5 py-2.5 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: skinUi.borderColor }}
        >
          <span className="text-[11px] text-slate-400 flex items-center gap-1">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            目前持有 {coins} 金幣
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToShop();
            }}
            className="native-tap h-8 px-3 rounded-[9px] bg-white/[0.08] hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            前往完整皮膚商店與設定
          </button>
        </div>
      </div>
    </div>
  );
};
