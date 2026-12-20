import React, { useMemo } from 'react';
import type { SkinAssets, SkinBgMode, SkinThemeStyle } from '../types/rhythm';

interface SkinAtmosphereLayerProps {
  themeStyle: SkinThemeStyle;
  bgMode?: SkinBgMode;
  assets?: SkinAssets;
}

export const SkinAtmosphereLayer: React.FC<SkinAtmosphereLayerProps> = ({
  themeStyle,
  bgMode,
  assets,
}) => {
  const particles = useMemo(() => {
    const count =
      themeStyle === 'christmas' ||
      themeStyle === 'sakura' ||
      themeStyle === 'ocean' ||
      themeStyle === 'matcha' ||
      themeStyle === 'matsuri' ||
      themeStyle === 'gothic' ||
      themeStyle === 'pixel'
        ? 18
        : 0;
    return Array.from({ length: count }, (_, idx) => ({
      id: idx,
      leftPct: ((idx * 37 + 11) % 94) + 3,
      topPct: ((idx * 53 + 7) % 88) + 6,
      sizePx: 6 + ((idx * 5) % 9),
      delaySec: ((idx * 1.37) % 9).toFixed(2),
      durationSec: (7.0 + ((idx * 1.9) % 7)).toFixed(2),
      opacity: 0.24 + ((idx % 4) * 0.11),
    }));
  }, [themeStyle]);

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      aria-hidden="true"
    >
      {/* Custom skin full background image if enabled */}
      {bgMode === 'custom' && assets?.background && (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-24 blur-[2px] scale-105"
          style={{ backgroundImage: `url(${assets.background})` }}
        />
      )}

      {/* Matsuri Festival Warm Lantern Glow + Washi Stripes */}
      {themeStyle === 'matsuri' && (
        <>
          <div
            className="absolute inset-0 opacity-24"
            style={{
              backgroundImage:
                'radial-gradient(ellipse at 20% 0%, rgba(245,158,11,0.34), transparent 45%), radial-gradient(ellipse at 80% 0%, rgba(239,68,68,0.32), transparent 45%), repeating-linear-gradient(90deg, rgba(254,243,199,0.03) 0px, rgba(254,243,199,0.03) 1px, transparent 1px, transparent 54px)',
            }}
          />
          {particles.map((p) => (
            <span
              key={p.id}
              className="absolute bottom-[-22px] rounded-full bg-gradient-to-t from-amber-500 to-yellow-200 shadow-[0_0_12px_rgba(251,191,36,0.75)] motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                width: `${Math.max(4, p.sizePx - 2)}px`,
                height: `${Math.max(4, p.sizePx - 2)}px`,
                opacity: p.opacity + 0.08,
                animation: `skinRiseUp ${p.durationSec}s ease-out ${p.delaySec}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* Cyber Neon Perspective Laser Grid */}
      {themeStyle === 'cyber' && (
        <>
          <div
            className="absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(rgba(56, 189, 248, 0.28) 1px, transparent 1px), linear-gradient(90deg, rgba(217, 70, 239, 0.24) 1px, transparent 1px)',
              backgroundSize: '40px 40px',
              maskImage: 'radial-gradient(circle at 50% 42%, black 28%, transparent 88%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 42%, black 28%, transparent 88%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-56 opacity-25"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(192,132,252,0.18) 55%, rgba(34,211,238,0.28) 100%)',
            }}
          />
        </>
      )}

      {/* Gothic Velvet Diamond Lattice + Rose Window Glow + Embers */}
      {themeStyle === 'gothic' && (
        <>
          <div
            className="absolute inset-0 opacity-24"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, rgba(192,132,252,0.18) 0px, rgba(192,132,252,0.18) 1px, transparent 1px, transparent 28px), repeating-linear-gradient(-45deg, rgba(225,29,72,0.14) 0px, rgba(225,29,72,0.14) 1px, transparent 1px, transparent 28px)',
            }}
          />
          <div
            className="absolute left-1/2 top-0 -translate-x-1/2 w-[520px] h-[520px] rounded-full opacity-20"
            style={{
              background:
                'radial-gradient(circle, rgba(225,29,72,0.45) 0%, rgba(168,85,247,0.22) 45%, transparent 72%)',
            }}
          />
          {particles.slice(0, 12).map((p) => (
            <span
              key={p.id}
              className="absolute bottom-[-20px] rotate-45 bg-gradient-to-t from-rose-500 to-fuchsia-200 shadow-[0_0_10px_rgba(244,63,94,0.8)] motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                width: `${Math.max(4, p.sizePx - 3)}px`,
                height: `${Math.max(4, p.sizePx - 3)}px`,
                opacity: p.opacity,
                animation: `skinRiseUp ${p.durationSec}s ease-in ${p.delaySec}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* Retro 8-Bit Scanlines + Pixel Grid + Floating Pixel Stars */}
      {themeStyle === 'pixel' && (
        <>
          <div
            className="absolute inset-0 opacity-24"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(255,255,255,0.07) 0px, rgba(255,255,255,0.07) 1px, transparent 1px, transparent 4px), linear-gradient(90deg, rgba(34,211,238,0.14) 1px, transparent 1px)',
              backgroundSize: '100% 4px, 32px 32px',
            }}
          />
          {particles.slice(0, 12).map((p) => (
            <span
              key={p.id}
              className="absolute motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                top: `${p.topPct}%`,
                width: `${Math.max(4, Math.round(p.sizePx * 0.65))}px`,
                height: `${Math.max(4, Math.round(p.sizePx * 0.65))}px`,
                backgroundColor: p.id % 3 === 0 ? '#FACC15' : p.id % 3 === 1 ? '#22D3EE' : '#FB7185',
                opacity: p.opacity + 0.12,
                boxShadow: '0 0 0 2px rgba(255,255,255,0.2)',
              }}
            />
          ))}
        </>
      )}

      {/* Sakura Spring Canopy Glow + Falling Petals */}
      {themeStyle === 'sakura' && (
        <>
          <div
            className="absolute inset-x-0 top-0 h-64 opacity-25"
            style={{
              background:
                'radial-gradient(ellipse at 18% 0%, rgba(251,113,133,0.45), transparent 45%), radial-gradient(ellipse at 82% 0%, rgba(244,114,182,0.42), transparent 45%)',
            }}
          />
          {particles.map((p) => (
            <span
              key={p.id}
              className="absolute top-[-24px] rounded-tl-full rounded-br-full bg-gradient-to-br from-pink-100 via-pink-300 to-rose-400 shadow-[0_0_8px_rgba(249,168,212,0.45)] motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                width: `${p.sizePx + 4}px`,
                height: `${Math.max(6, Math.round(p.sizePx * 0.66))}px`,
                opacity: p.opacity + 0.1,
                animation: `skinFallDown ${p.durationSec}s linear ${p.delaySec}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* Christmas Pine + Ruby Vignette + Crystal Snowfall */}
      {themeStyle === 'christmas' && (
        <>
          <div
            className="absolute inset-0 opacity-24"
            style={{
              background:
                'radial-gradient(circle at 12% 10%, rgba(239,68,68,0.28), transparent 40%), radial-gradient(circle at 88% 12%, rgba(251,191,36,0.25), transparent 40%)',
            }}
          />
          {particles.map((p) => (
            <span
              key={p.id}
              className="absolute top-[-20px] rounded-full bg-white shadow-[0_0_10px_rgba(224,242,254,0.9)] motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                width: `${Math.max(4, p.sizePx - 1)}px`,
                height: `${Math.max(4, p.sizePx - 1)}px`,
                opacity: p.opacity + 0.18,
                animation: `skinFallDown ${p.durationSec}s linear ${p.delaySec}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* Ocean Caustic Light Shafts + Layered Rising Bubbles */}
      {themeStyle === 'ocean' && (
        <>
          <div
            className="absolute inset-0 opacity-22"
            style={{
              background:
                'linear-gradient(118deg, transparent 20%, rgba(94,234,212,0.16) 28%, transparent 36%, transparent 58%, rgba(56,189,248,0.16) 66%, transparent 74%)',
            }}
          />
          {particles.map((p) => (
            <span
              key={p.id}
              className="absolute bottom-[-24px] rounded-full border border-teal-100/80 bg-cyan-200/15 shadow-[inset_0_0_4px_rgba(255,255,255,0.4)] motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                width: `${p.sizePx + 3}px`,
                height: `${p.sizePx + 3}px`,
                opacity: p.opacity + 0.08,
                animation: `skinRiseUp ${p.durationSec}s ease-in ${p.delaySec}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* Matcha Bamboo Silhouettes + Emerald Fireflies */}
      {themeStyle === 'matcha' && (
        <>
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(16,185,129,0.28) 0px, rgba(16,185,129,0.28) 6px, transparent 6px, transparent 140px)',
              backgroundSize: '140px 100%',
              maskImage: 'linear-gradient(90deg, black 0%, transparent 18%, transparent 82%, black 100%)',
              WebkitMaskImage:
                'linear-gradient(90deg, black 0%, transparent 18%, transparent 82%, black 100%)',
            }}
          />
          {particles.map((p) => (
            <span
              key={p.id}
              className="absolute bottom-[-20px] rounded-full bg-emerald-200 shadow-[0_0_12px_rgba(163,230,53,0.85)] motion-reduce:hidden"
              style={{
                left: `${p.leftPct}%`,
                width: `${Math.max(4, p.sizePx - 2)}px`,
                height: `${Math.max(4, p.sizePx - 2)}px`,
                opacity: p.opacity + 0.14,
                animation: `skinRiseUp ${p.durationSec}s ease-in ${p.delaySec}s infinite`,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
};
