import type { HitEffectId } from '../types/rhythm';

export interface CanvasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'star' | 'shard' | 'diamond';
  rotation: number;
  vRot: number;
}

export interface HitBurst {
  x: number;
  y: number;
  color: string;
  critical: boolean;
  createdAt: number;
  durationMs: number;
  width: number;
}

const MAX_PARTICLES = 90;
const MAX_BURSTS = 24;

export function spawnHitEffect(
  effectId: HitEffectId,
  bursts: HitBurst[],
  particles: CanvasParticle[],
  x: number,
  y: number,
  color: string,
  critical: boolean,
  nowMs: number,
  width = 48
) {
  if (bursts.length >= MAX_BURSTS) {
    bursts.shift();
  }
  bursts.push({
    x,
    y,
    color,
    critical,
    createdAt: nowMs,
    durationMs: effectId === 'minimal-flash' ? 190 : 320,
    width,
  });

  if (effectId === 'minimal-flash') return;

  const count =
    effectId === 'spark-shower'
      ? critical
        ? 14
        : 9
      : effectId === 'sekai-burst'
        ? critical
          ? 12
          : 8
        : 5;

  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    const isUpwardMote = effectId === 'sekai-burst' && i % 2 === 1;
    const angle =
      effectId === 'spark-shower' || isUpwardMote
        ? -Math.PI / 2 + (Math.random() - 0.5) * 1.15
        : (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const speed =
      effectId === 'spark-shower' || isUpwardMote
        ? 2.2 + Math.random() * 4.4
        : 1.5 + Math.random() * 3.2;

    particles.push({
      x: x + (Math.random() - 0.5) * (width * 0.65),
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: critical ? 4.2 + Math.random() * 4 : 3.2 + Math.random() * 3.2,
      color: critical && i % 2 === 0 ? '#FEF08A' : i % 3 === 0 ? '#FFFFFF' : color,
      alpha: 1,
      life: 0,
      maxLife: isUpwardMote ? 420 : effectId === 'spark-shower' ? 380 : 300,
      shape:
        effectId === 'sekai-burst'
          ? isUpwardMote
            ? 'diamond'
            : i % 4 === 0
              ? 'star'
              : 'shard'
          : 'circle',
      rotation: isUpwardMote ? 0 : Math.random() * Math.PI * 2,
      vRot: isUpwardMote ? (Math.random() - 0.5) * 0.06 : (Math.random() - 0.5) * 0.22,
    });
  }
}

export function renderBurstsAndParticles(
  ctx: CanvasRenderingContext2D,
  effectId: HitEffectId,
  bursts: HitBurst[],
  particles: CanvasParticle[],
  nowMs: number,
  dtMs: number
) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    const age = (nowMs - b.createdAt) / b.durationMs;
    if (age >= 1) {
      bursts.splice(i, 1);
      continue;
    }

    const ease = 1 - Math.pow(1 - age, 3);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - age);

    if (effectId === 'sekai-burst') {
      const r = b.width * (0.45 + ease * 0.9);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = Math.max(1.5, (1 - age) * (b.critical ? 3.8 : 2.6));
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.stroke();

      const d = r * 0.72;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = (1 - age) * 0.34;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - d);
      ctx.lineTo(b.x + d * 1.15, b.y);
      ctx.lineTo(b.x, b.y + d);
      ctx.lineTo(b.x - d * 1.15, b.y);
      ctx.closePath();
      ctx.fill();
    } else if (effectId === 'ripple-wave') {
      const r1 = b.width * (0.3 + ease * 1.15);
      const r2 = b.width * (0.15 + ease * 0.72);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = Math.max(1.5, (1 - age) * 3.2);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1, (1 - age) * 1.8);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r2, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = b.color;
      ctx.globalAlpha = (1 - age) * 0.42;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.width * (0.5 + ease * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  const step = Math.max(0, Math.min(2.5, dtMs / 16.6667));
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dtMs;
    if (p.life >= p.maxLife) {
      particles.splice(i, 1);
      continue;
    }

    p.x += p.vx * step;
    p.y += p.vy * step;
    if (effectId === 'spark-shower') {
      p.vy += 0.12 * step;
    }
    p.rotation += p.vRot * step;
    const progress = p.life / p.maxLife;
    const alpha = Math.max(0, 1 - progress * progress);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = p.color;

    if (p.shape === 'diamond') {
      const s = p.size * (1 - progress * 0.25);
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.25);
      ctx.lineTo(s * 0.85, 0);
      ctx.lineTo(0, s * 1.25);
      ctx.lineTo(-s * 0.85, 0);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'star') {
      const s = p.size * (1 - progress * 0.35);
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.35);
      ctx.lineTo(s * 0.38, -s * 0.38);
      ctx.lineTo(s * 1.35, 0);
      ctx.lineTo(s * 0.38, s * 0.38);
      ctx.lineTo(0, s * 1.35);
      ctx.lineTo(-s * 0.38, s * 0.38);
      ctx.lineTo(-s * 1.35, 0);
      ctx.lineTo(-s * 0.38, -s * 0.38);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'shard') {
      const s = p.size * (1 - progress * 0.3);
      ctx.fillRect(-s * 0.6, -s * 0.25, s * 1.2, s * 0.5);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1 - progress * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
