import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Loader2, Square, Volume2 } from 'lucide-react';
import type { ClearRankTier, SkinThemeStyle, SkinUiTheme } from '../types/rhythm';
import { CoverImage } from './CoverImage';
import { DifficultyDiamonds } from './DifficultyDiamonds';

export interface HalfCdSongItem {
  id: string;
  title: string;
  artist: string;
  metaText: string;
  badgeText?: string;
  coverUrl: string;
  proxyCover?: boolean;
  previewUrl?: string;
  diamonds?: ClearRankTier[];
}

interface HalfCdCarouselProps {
  items: HalfCdSongItem[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  accent: 'sekai' | 'osu' | 'taiko';
  skinUi?: SkinUiTheme;
  themeStyle?: SkinThemeStyle;
  loading?: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onReachEnd?: () => void;
  emptyText?: string;
  previewingUrl: string | null;
  onTogglePreview: (url: string) => void;
}

function wrapIndex(raw: number, len: number): number {
  if (len <= 0) return 0;
  return ((raw % len) + len) % len;
}

function shortestSignedDelta(from: number, to: number, len: number): number {
  if (len <= 1) return 0;
  let diff = (to - from) % len;
  if (diff > len / 2) diff -= len;
  if (diff < -len / 2) diff += len;
  return diff;
}

export const HalfCdCarousel: React.FC<HalfCdCarouselProps> = ({
  items,
  activeIndex,
  onSelectIndex,
  accent,
  skinUi,
  themeStyle = 'classic',
  loading = false,
  loadingMore = false,
  hasMore = false,
  onReachEnd,
  emptyText = '找不到符合條件的曲目',
  previewingUrl,
  onTogglePreview,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 375, height: 340 });

  // posRef can grow unboundedly positive or negative so dragging/spinning feels truly endless.
  const [visualPos, setVisualPos] = useState<number>(activeIndex);
  const posRef = useRef<number>(activeIndex);
  const targetRef = useRef<number>(activeIndex);
  const animRafRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);

  const itemsCountRef = useRef<number>(items.length);
  const activeIndexRef = useRef<number>(activeIndex);
  const hasMoreRef = useRef<boolean>(hasMore);
  const loadingMoreRef = useRef<boolean>(loadingMore);
  const loadingRef = useRef<boolean>(loading);
  const onReachEndRef = useRef(onReachEnd);
  const onSelectIndexRef = useRef(onSelectIndex);

  itemsCountRef.current = items.length;
  activeIndexRef.current = activeIndex;
  hasMoreRef.current = hasMore;
  loadingMoreRef.current = loadingMore;
  loadingRef.current = loading;
  onReachEndRef.current = onReachEnd;
  onSelectIndexRef.current = onSelectIndex;

  const dragRef = useRef<{
    pointerId: number;
    lastY: number;
    lastTime: number;
    totalMove: number;
    velocityItemsPerMs: number;
  } | null>(null);

  const headSignatureRef = useRef<string>('');
  const prevActiveRef = useRef<number>(activeIndex);
  const lastRequestedEndAtLenRef = useRef<number>(-1);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stopAnim = () => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  };

  const maybeTriggerInfiniteLoad = (rawPos: number) => {
    const len = itemsCountRef.current;
    if (
      len > 0 &&
      hasMoreRef.current &&
      !loadingRef.current &&
      !loadingMoreRef.current &&
      lastRequestedEndAtLenRef.current !== len
    ) {
      const wrapped = wrapIndex(rawPos, len);
      // Only trigger appending when scrolling down toward the tail of the current list
      if (wrapped >= len - 6 && wrapped < len - 0.5 && rawPos >= 0) {
        lastRequestedEndAtLenRef.current = len;
        onReachEndRef.current?.();
      }
    }
  };

  const animateSnapToRaw = (rawTarget: number, notifyParent = false) => {
    const len = itemsCountRef.current;
    if (len === 0) return;

    const finalTarget = len === 1 ? 0 : rawTarget;
    targetRef.current = finalTarget;
    const wrappedTarget = wrapIndex(Math.round(finalTarget), len);
    prevActiveRef.current = wrappedTarget;

    if (notifyParent && wrappedTarget !== activeIndexRef.current) {
      onSelectIndexRef.current(wrappedTarget);
    }

    maybeTriggerInfiniteLoad(finalTarget);
    stopAnim();

    let lastTs = performance.now();
    const tick = (now: number) => {
      if (isDraggingRef.current) {
        animRafRef.current = null;
        return;
      }
      const dt = Math.min(32, Math.max(4, now - lastTs));
      lastTs = now;

      const diff = targetRef.current - posRef.current;
      const factor = 1 - Math.exp(-0.017 * dt);
      const next = posRef.current + diff * factor;

      if (Math.abs(diff) < 0.0025) {
        posRef.current = targetRef.current;
        setVisualPos(targetRef.current);
        animRafRef.current = null;
        return;
      }

      posRef.current = next;
      setVisualPos(next);
      animRafRef.current = requestAnimationFrame(tick);
    };

    animRafRef.current = requestAnimationFrame(tick);
  };

  const animateSnapToIndex = (targetIdx: number, notifyParent = false) => {
    const len = itemsCountRef.current;
    if (len === 0) return;
    if (len === 1) {
      animateSnapToRaw(0, notifyParent);
      return;
    }
    const delta = shortestSignedDelta(posRef.current, targetIdx, len);
    animateSnapToRaw(Math.round(posRef.current + delta), notifyParent);
  };

  const animateCoastAndSnap = (initialVelItemsPerMs: number) => {
    stopAnim();
    let vel = Math.max(-0.12, Math.min(0.12, initialVelItemsPerMs));
    let lastTs = performance.now();

    const coastTick = (now: number) => {
      if (isDraggingRef.current) {
        animRafRef.current = null;
        return;
      }

      const dt = Math.min(32, Math.max(4, now - lastTs));
      lastTs = now;

      const len = itemsCountRef.current;
      if (len <= 1) {
        animateSnapToRaw(0, true);
        return;
      }

      posRef.current += vel * dt;
      vel *= Math.exp(-0.0033 * dt);
      setVisualPos(posRef.current);
      maybeTriggerInfiniteLoad(posRef.current);

      if (Math.abs(vel) < 0.0042) {
        const snapRaw = Math.round(posRef.current + vel * 48);
        animateSnapToRaw(snapRaw, true);
        return;
      }

      animRafRef.current = requestAnimationFrame(coastTick);
    };

    animRafRef.current = requestAnimationFrame(coastTick);
  };

  useEffect(() => {
    if (items.length === 0) {
      headSignatureRef.current = '';
      lastRequestedEndAtLenRef.current = -1;
      stopAnim();
      posRef.current = 0;
      targetRef.current = 0;
      prevActiveRef.current = 0;
      setVisualPos(0);
      return;
    }

    const headSig = items.slice(0, 4).map((i) => i.id).join('|');
    if (headSig !== headSignatureRef.current) {
      headSignatureRef.current = headSig;
      lastRequestedEndAtLenRef.current = -1;
      stopAnim();
      const safeIdx = wrapIndex(activeIndex, items.length);
      posRef.current = safeIdx;
      targetRef.current = safeIdx;
      prevActiveRef.current = safeIdx;
      setVisualPos(safeIdx);
      return;
    }

    if (prevActiveRef.current !== activeIndex && !isDraggingRef.current) {
      animateSnapToIndex(activeIndex, false);
    }
  }, [items, activeIndex]);

  useEffect(() => {
    return () => stopAnim();
  }, []);

  const stepBy = (delta: number) => {
    if (items.length <= 1) return;
    const base = Math.round(targetRef.current);
    animateSnapToRaw(base + delta, true);
  };

  const discSize = Math.round(
    Math.max(198, Math.min(stageSize.height * 0.88, stageSize.width * 0.78, 356))
  );
  const discRadius = discSize / 2;
  const cdCenterX = Math.round(-discSize * 0.16);
  const cdGapPx = stageSize.width < 340 ? 10 : 14;

  const cardHeight = stageSize.height < 270 ? 60 : stageSize.height < 360 ? 66 : 74;
  const cardStepPx = cardHeight + (stageSize.height < 270 ? 10 : 14);
  const maxArcLeft = Math.round(cdCenterX + discRadius + cdGapPx);
  const cardWidth = Math.max(178, Math.round(stageSize.width - maxArcLeft - 12));

  const getArcLeftForDy = (dy: number): number => {
    const closestDy = Math.max(0, Math.abs(dy) - cardHeight * 0.34);
    if (closestDy < discRadius) {
      const cdEdgeX = cdCenterX + Math.sqrt(discRadius * discRadius - closestDy * closestDy);
      return Math.max(12, Math.round(cdEdgeX + cdGapPx));
    }
    const overshoot = closestDy - discRadius;
    return Math.max(12, Math.round(cdCenterX + cdGapPx - overshoot * 0.25));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (items.length === 0 || loading) return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    stopAnim();
    isDraggingRef.current = true;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    dragRef.current = {
      pointerId: e.pointerId,
      lastY: e.clientY,
      lastTime: performance.now(),
      totalMove: 0,
      velocityItemsPerMs: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dy = e.clientY - drag.lastY;
    const dt = Math.max(4, now - drag.lastTime);

    drag.totalMove += Math.abs(dy);
    const deltaItems = -dy / cardStepPx;
    const instantVel = deltaItems / dt;
    drag.velocityItemsPerMs = drag.velocityItemsPerMs * 0.45 + instantVel * 0.55;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    if (items.length <= 1) {
      posRef.current = 0;
      setVisualPos(0);
      return;
    }

    const next = posRef.current + deltaItems;
    posRef.current = next;
    setVisualPos(next);
    maybeTriggerInfiniteLoad(next);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    isDraggingRef.current = false;
    dragRef.current = null;

    if (drag.totalMove < 8) {
      const cardEl = (e.target as HTMLElement).closest('[data-song-slot]') as HTMLElement | null;
      if (cardEl) {
        const clickedSlot = Number(cardEl.dataset.songSlot);
        if (Number.isFinite(clickedSlot)) {
          animateSnapToRaw(clickedSlot, true);
          return;
        }
      }
      const cdEl = (e.target as HTMLElement).closest('[data-fixed-cd="true"]');
      if (cdEl && activeItem?.previewUrl) {
        onTogglePreview(activeItem.previewUrl);
      }
      animateSnapToRaw(Math.round(posRef.current), true);
      return;
    }

    const sinceLastMs = performance.now() - drag.lastTime;
    const releaseVel = sinceLastMs < 85 ? drag.velocityItemsPerMs : 0;

    if (Math.abs(releaseVel) >= 0.005) {
      animateCoastAndSnap(releaseVel);
    } else {
      animateSnapToRaw(Math.round(posRef.current), true);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (items.length <= 1 || loading) return;
    if (Math.abs(e.deltaY) < 4) return;
    const steps = Math.abs(e.deltaY) > 110 ? (e.deltaY > 0 ? 3 : -3) : e.deltaY > 0 ? 1 : -1;
    stepBy(steps);
  };

  const settledSlot = Math.round(visualPos);
  const settledIndex = wrapIndex(settledSlot, items.length);
  const activeItem = items[settledIndex] || items[wrapIndex(activeIndex, items.length)] || null;

  const isSekai = accent === 'sekai';
  const isTaiko = accent === 'taiko';

  const glowColor = isTaiko
    ? 'rgba(239, 68, 68, 0.28)'
    : skinUi?.cdGlowColor ||
      (isSekai ? 'rgba(45, 212, 191, 0.22)' : 'rgba(236, 72, 153, 0.22)');
  const accentColor = isTaiko
    ? '#F87171'
    : skinUi?.accentPrimary || (isSekai ? '#2DD4BF' : '#F472B6');
  const cdBorderColor = isTaiko
    ? 'rgba(251, 191, 36, 0.72)'
    : skinUi?.cdBorderColor ||
      (isSekai ? 'rgba(45, 212, 191, 0.65)' : 'rgba(236, 72, 153, 0.65)');
  const cardRadius = skinUi?.radiusCard || '16px';
  const btnRadius = skinUi?.radiusButton || '12px';

  const isPreviewPlaying = Boolean(activeItem?.previewUrl && previewingUrl === activeItem.previewUrl);

  const visibleSlots: number[] = [];
  if (items.length === 1) {
    visibleSlots.push(0);
  } else if (items.length > 1) {
    const halfSpan = Math.min(3, Math.floor((items.length - 1) / 2));
    const minSlot = Math.floor(visualPos) - Math.max(3, halfSpan);
    const maxSlot = Math.ceil(visualPos) + Math.max(3, halfSpan);
    // Avoid duplicating the exact same item at both extremes when items.length is very small
    const maxRender = Math.min(items.length, 7);
    const center = Math.round(visualPos);
    const start = center - Math.floor((maxRender - 1) / 2);
    for (let i = 0; i < maxRender; i++) {
      const slot = start + i;
      if (slot >= minSlot - 1 && slot <= maxSlot + 1) {
        visibleSlots.push(slot);
      }
    }
  }

  const scrollRotationDeg = visualPos * 56;

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onWheel={handleWheel}
      className="relative flex-1 min-h-0 -mx-3 wide:mx-0 wide:border overflow-hidden select-none touch-canvas"
      style={{
        borderRadius: undefined,
        borderColor: skinUi?.borderColor || 'rgba(255,255,255,0.07)',
      }}
    >
      {/* Subtle native radial glow emerging behind the fixed CD */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 8% 50%, ${glowColor} 0%, rgba(7, 8, 12, 0) 64%)`,
        }}
      />

      {/* Orbital guide rail echoing the CD contour */}
      <div
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full border ${
          themeStyle === 'pixel' ? 'border-dashed' : ''
        }`}
        style={{
          width: `${discSize + cdGapPx * 2}px`,
          height: `${discSize + cdGapPx * 2}px`,
          left: `${cdCenterX - discRadius - cdGapPx}px`,
          borderColor: skinUi?.borderColor || 'rgba(255, 255, 255, 0.06)',
        }}
      />

      {loading ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentColor }} />
          <span className="text-xs font-medium tracking-wide">正在載入曲庫唱片...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-400 px-6 text-center">
          <Disc3 className="w-7 h-7 text-slate-500" />
          <span className="text-sm">{emptyText}</span>
        </div>
      ) : (
        <>
          {/* FIXED LARGE ROTATING CD ON LEFT EDGE */}
          {activeItem && (
            <div
              data-fixed-cd="true"
              style={{
                width: `${discSize}px`,
                height: `${discSize}px`,
                left: `${cdCenterX - discRadius}px`,
                top: '50%',
                transform: 'translate3d(0, -50%, 0)',
              }}
              className="absolute z-10 cursor-pointer"
              title={activeItem.previewUrl ? '點擊唱片試聽 / 停止' : undefined}
            >
              {/* Taiko festive lacquer outer ring */}
              {isTaiko && (
                <div
                  className="pointer-events-none absolute -inset-[5px] rounded-full opacity-90"
                  style={{
                    background:
                      'repeating-conic-gradient(#DC2626 0deg 18deg, #F59E0B 18deg 24deg, #0284C7 24deg 42deg, #F59E0B 42deg 48deg)',
                    padding: '4px',
                  }}
                />
              )}
              {/* Festive / Cyber Outer Rim Ring */}
              {!isTaiko && themeStyle === 'christmas' && (
                <div
                  className="pointer-events-none absolute -inset-[5px] rounded-full opacity-90"
                  style={{
                    background:
                      'repeating-conic-gradient(#DC2626 0deg 14deg, #FFFFFF 14deg 28deg, #16A34A 28deg 42deg)',
                    padding: '4px',
                  }}
                />
              )}
              {!isTaiko && themeStyle === 'cyber' && (
                <div
                  className="pointer-events-none absolute -inset-[5px] rounded-full border-2 border-dashed opacity-75"
                  style={{ borderColor: skinUi?.accentSecondary || '#C084FC' }}
                />
              )}

              <div
                className="relative w-full h-full rounded-full overflow-hidden border-[2px] transition-colors"
                style={{
                  borderColor: cdBorderColor,
                  boxShadow: `0 0 42px ${glowColor}, inset 0 0 22px rgba(0,0,0,0.68)`,
                }}
              >
                <div
                  className="w-full h-full rounded-full will-change-transform"
                  style={{ transform: `rotate(${scrollRotationDeg}deg)` }}
                >
                  <div
                    className={`w-full h-full rounded-full overflow-hidden ${
                      isPreviewPlaying ? 'cd-spin-fast' : 'cd-spin-slow'
                    }`}
                  >
                    <CoverImage
                      src={activeItem.coverUrl}
                      alt={activeItem.title}
                      proxy={activeItem.proxyCover}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                {/* Fixed studio light reflection & optical grooves */}
                <div
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      themeStyle === 'minimal'
                        ? 'radial-gradient(circle, transparent 48%, rgba(0,0,0,0.42) 100%)'
                        : 'conic-gradient(from 32deg, rgba(255,255,255,0.22) 0deg, transparent 52deg, rgba(255,255,255,0.06) 145deg, transparent 215deg, rgba(255,255,255,0.20) 288deg, transparent 360deg)',
                  }}
                />
                <div
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      'repeating-radial-gradient(circle, rgba(255,255,255,0.032) 0px, rgba(255,255,255,0.032) 1px, transparent 1px, transparent 6px)',
                  }}
                />

                {/* Center Polycarbonate Clamping Ring & Dark Spindle Hub */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className="rounded-full border border-white/40 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center shadow-inner"
                    style={{
                      width: `${Math.round(discSize * 0.27)}px`,
                      height: `${Math.round(discSize * 0.27)}px`,
                    }}
                  >
                    <div
                      className="rounded-full border-2"
                      style={{
                        width: `${Math.round(discSize * 0.11)}px`,
                        height: `${Math.round(discSize * 0.11)}px`,
                        backgroundColor: skinUi?.bgBase || '#07080C',
                        borderColor: cdBorderColor,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TEXTURED HORIZONTAL RECTANGULAR CARDS GLIDING ALONG THE INFINITE CD ARC */}
          <div className="relative z-20 w-full h-full pointer-events-none">
            {visibleSlots.map((slot) => {
              const idx = wrapIndex(slot, items.length);
              const item = items[idx];
              if (!item) return null;

              const delta = slot - visualPos;
              const absD = Math.abs(delta);
              const yOffset = delta * cardStepPx;

              if (Math.abs(yOffset) > stageSize.height * 0.68 + cardHeight) return null;

              const arcLeftX = getArcLeftForDy(yOffset);
              const isFocused = slot === settledSlot && absD < 0.45;
              const opacity = Math.max(0.24, 1 - absD * 0.28);
              const isItemPreview = Boolean(item.previewUrl && previewingUrl === item.previewUrl);

              return (
                <div
                  key={`${item.id}::${idx}`}
                  data-song-slot={slot}
                  data-song-index={idx}
                  style={{
                    width: `${cardWidth}px`,
                    height: `${cardHeight}px`,
                    left: 0,
                    top: '50%',
                    opacity,
                    zIndex: isFocused ? 30 : Math.round(25 - absD * 3),
                    transform: `translate3d(${arcLeftX}px, calc(-50% + ${yOffset}px), 0)`,
                    pointerEvents: 'auto',
                    borderRadius: cardRadius,
                    background: isFocused
                      ? skinUi?.surfaceElevated || 'rgba(17, 25, 38, 0.94)'
                      : skinUi?.surfaceBg || 'rgba(255, 255, 255, 0.045)',
                    borderColor: isFocused
                      ? accentColor
                      : skinUi?.borderColor || 'rgba(255, 255, 255, 0.08)',
                    boxShadow: isFocused
                      ? `inset 0 1px 0 rgba(255,255,255,0.16), 0 12px 28px rgba(0,0,0,0.58), 0 0 22px ${glowColor}`
                      : 'inset 0 1px 0 rgba(255,255,255,0.05), 0 6px 16px rgba(0,0,0,0.36)',
                  }}
                  className="absolute border px-3 py-2 flex items-center gap-2.5 cursor-pointer will-change-transform backdrop-blur-xl transition-[border-color,box-shadow] duration-150"
                >
                  {/* Tactile Left Indicator Strip */}
                  <div
                    className="w-1 self-stretch rounded-full shrink-0 transition-colors"
                    style={{
                      backgroundColor: isFocused ? accentColor : 'rgba(255,255,255,0.16)',
                      boxShadow: isFocused ? `0 0 10px ${accentColor}` : undefined,
                    }}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div
                        className={`font-display text-[13px] sm:text-sm font-bold truncate leading-tight tracking-tight min-w-0 ${
                          isFocused ? 'text-white' : 'text-slate-200'
                        }`}
                      >
                        {item.title}
                      </div>
                      {item.diamonds && item.diamonds.length > 0 && (
                        <DifficultyDiamonds tiers={item.diamonds} size="xs" />
                      )}
                    </div>
                    <div className="text-[11px] truncate mt-0.5" style={{ color: skinUi?.textMuted || '#94A3B8' }}>
                      {item.artist}
                    </div>
                    <div
                      className="font-mono-num text-[10px] sm:text-[11px] truncate mt-0.5 font-medium"
                      style={{ color: isFocused ? accentColor : '#64748B' }}
                    >
                      {item.metaText}
                    </div>
                  </div>

                  {item.previewUrl && isFocused && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePreview(item.previewUrl!);
                      }}
                      style={{
                        borderRadius: btnRadius,
                        backgroundColor: isItemPreview ? `${accentColor}30` : 'rgba(255,255,255,0.08)',
                        borderColor: isItemPreview ? accentColor : 'rgba(255,255,255,0.14)',
                        color: isItemPreview ? accentColor : '#F1F5F9',
                      }}
                      className="native-tap w-9 h-9 border flex items-center justify-center shrink-0"
                      aria-label={isItemPreview ? '停止試聽' : '試聽歌曲'}
                    >
                      {isItemPreview ? (
                        <Square className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Minimal Corner Track Index + Infinite Append Indicator */}
          <div className="pointer-events-none absolute top-2.5 right-3 z-40 flex items-center gap-1.5">
            {loadingMore && (
              <span className="flex items-center gap-1 text-[10px] text-slate-300 bg-black/55 px-2 py-0.5 rounded-md backdrop-blur-md">
                <Loader2 className="w-3 h-3 animate-spin" />
                載入更多
              </span>
            )}
            <span
              className="font-mono-num text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md backdrop-blur-md"
              style={{
                backgroundColor: `${skinUi?.bgBase || '#07080C'}B8`,
                color: accentColor,
              }}
            >
              {String(settledIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
