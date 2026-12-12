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
      themeStyle === 'galaxy' ||
      themeStyle === 'sunset' ||
      themeStyle === 'citrus'
        ? 16
        : 0;
    return Array.from({ length: count }, (_, idx) => ({
      id: idx,
      leftPct: ((idx * 37 + 11) % 94) + 3,
      topPct: ((idx * 53 + 7) % 88) + 6,
      sizePx: 6 + ((idx * 5) % 8),
      delaySec: ((idx * 1.37) % 9).toFixed(2),
      durationSec: (7.5 + ((idx * 1.9) % 7)).toFixed(2),
      opacity: 0.22 + ((idx % 4) * 0.1),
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
          className="absolute inset-0 bg-cover bg-center opacity-22 blur-[2px] scale-105"
          style={{ backgroundImage: `url(${assets.background})` }}
        />
      )}

      {/* Cyber Neon Laser Grid */}
      {themeStyle === 'cyber' && (
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(rgba(56, 189, 248, 0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(168, 85, 247, 0.2) 1px, transparent 1px)',
            backgroundSize: '42px 42px',
            maskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 85%)',
            WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 85%)',
          }}
        />
      )}

      {/* Gothic Velvet Diamond Lattice */}
      {themeStyle === 'gothic' && (
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(192,132,252,0.14) 0px, rgba(192,132,252,0.14) 1px, transparent 1px, transparent 28px), repeating-linear-gradient(-45deg, rgba(225,29,72,0.12) 0px, rgba(225,29,72,0.12) 1px, transparent 1px, transparent 28px)',
          }}
        />
      )}

      {/* Crimson Phantom Diagonal Stripes */}
      {themeStyle === 'crimson' && (
        <div
          className="absolute inset-0 opacity-18"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-32deg, rgba(239,68,68,0.18) 0px, rgba(239,68,68,0.18) 2px, transparent 2px, transparent 36px)',
          }}
        />
      )}

      {/* Retro 8-Bit Scanline + Pixel Grid */}
      {themeStyle === 'pixel' && (
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 4px), linear-gradient(90deg, rgba(34,211,238,0.12) 1px, transparent 1px)',
            backgroundSize: '100% 4px, 32px 32px',
          }}
        />
      )}

      {/* Minimal Matte Subtle Hairline */}
      {themeStyle === 'minimal' && (
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
      )}

      {/* Animated falling / rising ambient motes (respects prefers-reduced-motion) */}
      {themeStyle === 'sakura' &&
        particles.map((p) => (
          <span
            key={p.id}
            className="absolute top-[-24px] rounded-full bg-gradient-to-br from-pink-200 to-rose-400 motion-reduce:hidden"
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx + 3}px`,
              height: `${Math.max(5, Math.round(p.sizePx * 0.6))}px`,
              opacity: p.opacity,
              animation: `skinFallDown ${p.durationSec}s linear ${p.delaySec}s infinite`,
            }}
          />
        ))}

      {themeStyle === 'christmas' &&
        particles.map((p) => (
          <span
            key={p.id}
            className="absolute top-[-20px] rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.75)] motion-reduce:hidden"
            style={{
              left: `${p.leftPct}%`,
              width: `${Math.max(4, p.sizePx - 1)}px`,
              height: `${Math.max(4, p.sizePx - 1)}px`,
              opacity: p.opacity + 0.12,
              animation: `skinFallDown ${p.durationSec}s linear ${p.delaySec}s infinite`,
            }}
          />
        ))}

      {(themeStyle === 'ocean' || themeStyle === 'citrus') &&
        particles.map((p) => (
          <span
            key={p.id}
            className={`absolute bottom-[-24px] rounded-full border motion-reduce:hidden ${
              themeStyle === 'citrus'
                ? 'border-lime-200/70 bg-lime-300/15'
                : 'border-teal-200/70 bg-teal-300/15'
            }`}
            style={{
              left: `${p.leftPct}%`,
              width: `${p.sizePx + 2}px`,
              height: `${p.sizePx + 2}px`,
              opacity: p.opacity,
              animation: `skinRiseUp ${p.durationSec}s ease-in ${p.delaySec}s infinite`,
            }}
          />
        ))}

      {(themeStyle === 'matcha' || themeStyle === 'sunset') &&
        particles.map((p) => (
          <span
            key={p.id}
            className={`absolute bottom-[-20px] rounded-full motion-reduce:hidden ${
              themeStyle === 'matcha'
                ? 'bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.75)]'
                : 'bg-orange-300 shadow-[0_0_10px_rgba(251,146,60,0.85)]'
            }`}
            style={{
              left: `${p.leftPct}%`,
              width: `${Math.max(4, p.sizePx - 2)}px`,
              height: `${Math.max(4, p.sizePx - 2)}px`,
              opacity: p.opacity + 0.1,
              animation: `skinRiseUp ${p.durationSec}s ease-in ${p.delaySec}s infinite`,
            }}
          />
        ))}

      {themeStyle === 'galaxy' &&
        particles.map((p) => (
          <span
            key={p.id}
            className="absolute rounded-full bg-indigo-200 shadow-[0_0_10px_rgba(165,180,252,0.8)] motion-reduce:hidden"
            style={{
              left: `${p.leftPct}%`,
              top: `${p.topPct}%`,
              width: `${Math.max(3, p.sizePx - 3)}px`,
              height: `${Math.max(3, p.sizePx - 3)}px`,
              opacity: p.opacity + 0.15,
            }}
          />
        ))}
    </div>
  );
};
