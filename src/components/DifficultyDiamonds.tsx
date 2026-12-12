import React, { useId } from 'react';
import type { ClearRankTier } from '../types/rhythm';

interface DifficultyDiamondsProps {
  tiers: ClearRankTier[];
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const DifficultyDiamonds: React.FC<DifficultyDiamondsProps> = ({
  tiers,
  size = 'sm',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  if (!tiers || tiers.length === 0) return null;

  const px = size === 'xs' ? 9 : size === 'sm' ? 11 : 13;

  return (
    <span
      className={`inline-flex items-center gap-[3px] shrink-0 align-middle ${className}`}
      aria-label={`難度通關狀態（共 ${tiers.length} 個難度）`}
    >
      {tiers.map((tier, idx) => {
        const gradId = `ap-dia-${uid}-${idx}`;
        const fcGradId = `fc-dia-${uid}-${idx}`;
        const clearGradId = `cl-dia-${uid}-${idx}`;

        const title =
          tier === 'ap'
            ? 'ALL PERFECT'
            : tier === 'fc'
              ? 'FULL COMBO'
              : tier === 'clear'
                ? 'CLEAR'
                : '未通關';

        return (
          <svg
            key={idx}
            width={px}
            height={px}
            viewBox="0 0 16 16"
            className="shrink-0 overflow-visible"
            role="img"
            aria-label={title}
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="35%" stopColor="#FFFFFF" />
                <stop offset="70%" stopColor="#F472B6" />
                <stop offset="100%" stopColor="#FDE047" />
              </linearGradient>
              <linearGradient id={fcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F472B6" />
                <stop offset="50%" stopColor="#EC4899" />
                <stop offset="100%" stopColor="#FBCFE8" />
              </linearGradient>
              <linearGradient id={clearGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="55%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
            </defs>

            {tier === 'ap' && (
              <polygon
                points="8,0.6 15.4,8 8,15.4 0.6,8"
                fill={`url(#${gradId})`}
                stroke="#FFFFFF"
                strokeWidth="1.2"
                style={{
                  filter: 'drop-shadow(0 0 4px rgba(103,232,249,0.95))',
                }}
              />
            )}

            {tier === 'fc' && (
              <polygon
                points="8,1 15,8 8,15 1,8"
                fill={`url(#${fcGradId})`}
                stroke="#FBCFE8"
                strokeWidth="1.2"
                style={{
                  filter: 'drop-shadow(0 0 3px rgba(236,72,153,0.75))',
                }}
              />
            )}

            {tier === 'clear' && (
              <polygon
                points="8,1 15,8 8,15 1,8"
                fill={`url(#${clearGradId})`}
                stroke="#FEF3C7"
                strokeWidth="1.2"
                style={{
                  filter: 'drop-shadow(0 0 2.5px rgba(245,158,11,0.65))',
                }}
              />
            )}

            {tier === 'none' && (
              <polygon
                points="8,1.3 14.7,8 8,14.7 1.3,8"
                fill="#05070B"
                stroke="#64748B"
                strokeWidth="1.35"
              />
            )}

            {/* Inner crisp shine facet for cleared tiers */}
            {tier !== 'none' && (
              <polygon
                points="8,3.6 12.4,8 8,12.4 3.6,8"
                fill="rgba(255,255,255,0.28)"
              />
            )}
          </svg>
        );
      })}
    </span>
  );
};
