import type { SkinAssets, SkinThemeStyle } from '../types/rhythm';

export interface LoadedSkinImages {
  tap: HTMLImageElement | null;
  critical: HTMLImageElement | null;
  flick: HTMLImageElement | null;
  slide: HTMLImageElement | null;
  background: HTMLImageElement | null;
  osuCircle: HTMLImageElement | null;
  osuCursor: HTMLImageElement | null;
  don: HTMLImageElement | null;
  kat: HTMLImageElement | null;
  taikoBg: HTMLImageElement | null;
}

const imageCache = new Map<string, HTMLImageElement>();

export function loadCachedImage(
  src: string | undefined,
  onReady?: () => void
): HTMLImageElement | null {
  if (!src) return null;
  const cached = imageCache.get(src);
  if (cached) {
    if (cached.complete && cached.naturalWidth > 0) return cached;
    return null;
  }
  const img = new Image();
  if (!src.startsWith('data:')) {
    img.referrerPolicy = 'no-referrer';
  }
  img.onload = () => {
    imageCache.set(src, img);
    onReady?.();
  };
  img.src = src;
  imageCache.set(src, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function resolveLoadedSkinImages(
  assets?: SkinAssets,
  onAnyLoad?: () => void
): LoadedSkinImages {
  return {
    tap: loadCachedImage(assets?.tap, onAnyLoad),
    critical: loadCachedImage(assets?.critical, onAnyLoad),
    flick: loadCachedImage(assets?.flick, onAnyLoad),
    slide: loadCachedImage(assets?.slide, onAnyLoad),
    background: loadCachedImage(assets?.background, onAnyLoad),
    osuCircle: loadCachedImage(assets?.osuCircle, onAnyLoad),
    osuCursor: loadCachedImage(assets?.osuCursor, onAnyLoad),
    don: loadCachedImage(assets?.don, onAnyLoad),
    kat: loadCachedImage(assets?.kat, onAnyLoad),
    taikoBg: loadCachedImage(assets?.taikoBg, onAnyLoad),
  };
}

export async function compressDataUrlForCloud(
  dataUrl: string | undefined,
  maxChars = 155000,
  preferOpaque = false
): Promise<string | undefined> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return undefined;
  if (dataUrl.length <= maxChars) return dataUrl;
  if (typeof document === 'undefined') return undefined;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image data'));
      el.src = dataUrl;
    });

    const scales = [1, 0.78, 0.58];
    const mimes = preferOpaque ? ['image/jpeg', 'image/webp'] : ['image/webp', 'image/jpeg'];
    const qualities = [0.86, 0.72, 0.56];

    for (const scale of scales) {
      const w = Math.max(16, Math.round((img.naturalWidth || img.width || 128) * scale));
      const h = Math.max(16, Math.round((img.naturalHeight || img.height || 128) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      if (preferOpaque) {
        ctx.fillStyle = '#090B10';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);

      for (const mime of mimes) {
        for (const q of qualities) {
          const encoded = canvas.toDataURL(mime, q);
          if (encoded.startsWith('data:image/') && encoded.length <= maxChars) {
            return encoded;
          }
        }
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export interface AmbientParticle {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  alpha: number;
  hueIdx: number;
}

export function createAmbientParticles(count = 28): AmbientParticle[] {
  const arr: AmbientParticle[] = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.04,
      vy: 0.04 + Math.random() * 0.08,
      size: 0.5 + Math.random() * 1.1,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 1.4,
      alpha: 0.35 + Math.random() * 0.5,
      hueIdx: i % 3,
    });
  }
  return arr;
}

export function renderAmbientThemeAtmosphere(
  ctx: CanvasRenderingContext2D,
  theme: SkinThemeStyle,
  particles: AmbientParticle[],
  w: number,
  h: number,
  dpr: number,
  dtMs: number
) {
  const dt = Math.min(0.05, Math.max(0, dtMs / 1000));

  if (theme === 'christmas') {
    // Warm pine & festive ruby night glaze
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(12, 42, 34, 0.24)');
    bgTint.addColorStop(0.6, 'rgba(15, 23, 42, 0.12)');
    bgTint.addColorStop(1, 'rgba(127, 29, 29, 0.20)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + (p.vx + Math.sin(p.rot) * 0.015) * dt + 1) % 1;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      if (p.y > 1.05) {
        p.y = -0.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.6 + p.size * 3.2) * dpr;
      ctx.globalAlpha = p.alpha * 0.72;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(px, py, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      // Subtle 6-spoke crystal glint for larger flakes
      if (p.size > 1.05) {
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
        ctx.lineWidth = Math.max(1, dpr * 0.7);
        ctx.beginPath();
        for (let a = 0; a < 3; a++) {
          const ang = p.rot + (a * Math.PI) / 3;
          ctx.moveTo(px - Math.cos(ang) * r, py - Math.sin(ang) * r);
          ctx.lineTo(px + Math.cos(ang) * r, py + Math.sin(ang) * r);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (theme === 'sakura') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(80, 20, 48, 0.18)');
    bgTint.addColorStop(1, 'rgba(30, 12, 24, 0.14)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + (0.03 + p.vx) * dt + 1) % 1;
      p.y += p.vy * 0.85 * dt;
      p.rot += p.vRot * dt;
      if (p.y > 1.05) {
        p.y = -0.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const rx = (3.4 + p.size * 3.0) * dpr;
      const ry = rx * 0.55;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.alpha * 0.65;
      ctx.fillStyle = p.hueIdx === 0 ? '#FDA4AF' : p.hueIdx === 1 ? '#FBCFE8' : '#F472B6';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  } else if (theme === 'ocean') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(8, 47, 73, 0.24)');
    bgTint.addColorStop(1, 'rgba(6, 78, 59, 0.16)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + Math.sin(p.rot) * 0.015 * dt + 1) % 1;
      p.y -= p.vy * 0.7 * dt;
      p.rot += p.vRot * dt;
      if (p.y < -0.05) {
        p.y = 1.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.8 + p.size * 3.8) * dpr;
      ctx.globalAlpha = p.alpha * 0.5;
      ctx.strokeStyle = '#99F6E4';
      ctx.lineWidth = Math.max(1, dpr * 0.9);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(204, 251, 241, 0.22)';
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'cyber') {
    const bgTint = ctx.createLinearGradient(0, 0, w, h);
    bgTint.addColorStop(0, 'rgba(49, 16, 102, 0.18)');
    bgTint.addColorStop(1, 'rgba(8, 51, 68, 0.16)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);
  } else if (theme === 'pixel') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(17, 12, 42, 0.22)');
    bgTint.addColorStop(1, 'rgba(9, 11, 22, 0.16)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);
  } else if (theme === 'matcha') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(6, 40, 26, 0.24)');
    bgTint.addColorStop(1, 'rgba(14, 28, 12, 0.16)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + Math.sin(p.rot * 1.4) * 0.018 * dt + 1) % 1;
      p.y -= p.vy * 0.45 * dt;
      p.rot += p.vRot * dt;
      if (p.y < -0.05) {
        p.y = 1.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.2 + p.size * 2.6) * dpr;
      ctx.globalAlpha = p.alpha * (0.45 + 0.4 * Math.sin(p.rot * 2));
      ctx.fillStyle = p.hueIdx === 0 ? '#A7F3D0' : p.hueIdx === 1 ? '#FDE68A' : '#34D399';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'galaxy') {
    const bgTint = ctx.createLinearGradient(0, 0, w, h);
    bgTint.addColorStop(0, 'rgba(49, 46, 129, 0.22)');
    bgTint.addColorStop(1, 'rgba(88, 28, 135, 0.20)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.rot += p.vRot * 1.5 * dt;
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.5 + p.size * 3.2) * dpr;
      ctx.globalAlpha = p.alpha * (0.35 + 0.55 * Math.abs(Math.sin(p.rot)));
      ctx.fillStyle = p.hueIdx === 0 ? '#C7D2FE' : p.hueIdx === 1 ? '#F5D0FE' : '#BAE6FD';
      ctx.beginPath();
      ctx.moveTo(px, py - r);
      ctx.lineTo(px + r * 0.28, py - r * 0.28);
      ctx.lineTo(px + r, py);
      ctx.lineTo(px + r * 0.28, py + r * 0.28);
      ctx.lineTo(px, py + r);
      ctx.lineTo(px - r * 0.28, py + r * 0.28);
      ctx.lineTo(px - r, py);
      ctx.lineTo(px - r * 0.28, py - r * 0.28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'sunset') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(124, 45, 18, 0.20)');
    bgTint.addColorStop(1, 'rgba(136, 19, 55, 0.22)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + (p.vx * 1.2 + 0.015) * dt + 1) % 1;
      p.y -= p.vy * 1.05 * dt;
      p.rot += p.vRot * dt;
      if (p.y < -0.05) {
        p.y = 1.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.0 + p.size * 2.5) * dpr;
      ctx.globalAlpha = p.alpha * 0.72;
      ctx.fillStyle = p.hueIdx === 0 ? '#FDBA74' : p.hueIdx === 1 ? '#FB7185' : '#FDE047';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'citrus') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(20, 83, 45, 0.16)');
    bgTint.addColorStop(1, 'rgba(17, 94, 89, 0.18)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + Math.sin(p.rot) * 0.015 * dt + 1) % 1;
      p.y -= p.vy * 0.9 * dt;
      p.rot += p.vRot * dt;
      if (p.y < -0.05) {
        p.y = 1.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.4 + p.size * 3.0) * dpr;
      ctx.globalAlpha = p.alpha * 0.55;
      ctx.strokeStyle = p.hueIdx === 0 ? '#BEF264' : '#5EEAD4';
      ctx.lineWidth = Math.max(1, dpr * 0.85);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (theme === 'gothic') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(59, 7, 100, 0.22)');
    bgTint.addColorStop(1, 'rgba(76, 5, 25, 0.22)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);
  } else if (theme === 'matsuri') {
    const bgTint = ctx.createLinearGradient(0, 0, 0, h);
    bgTint.addColorStop(0, 'rgba(124, 24, 18, 0.22)');
    bgTint.addColorStop(1, 'rgba(42, 10, 8, 0.20)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const p of particles) {
      p.x = (p.x + Math.sin(p.rot * 1.2) * 0.015 * dt + 1) % 1;
      p.y -= p.vy * 0.68 * dt;
      p.rot += p.vRot * dt;
      if (p.y < -0.05) {
        p.y = 1.05;
        p.x = Math.random();
      }
      const px = p.x * w;
      const py = p.y * h;
      const r = (2.6 + p.size * 3.0) * dpr;
      ctx.globalAlpha = p.alpha * 0.72;
      ctx.fillStyle = p.hueIdx === 0 ? '#FEF08A' : p.hueIdx === 1 ? '#FB923C' : '#F87171';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'crimson') {
    const bgTint = ctx.createLinearGradient(0, 0, w, h);
    bgTint.addColorStop(0, 'rgba(127, 29, 29, 0.20)');
    bgTint.addColorStop(1, 'rgba(15, 23, 42, 0.16)');
    ctx.fillStyle = bgTint;
    ctx.fillRect(0, 0, w, h);
  }
}

export function traceSekaiNotePath(
  ctx: CanvasRenderingContext2D,
  theme: SkinThemeStyle,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (theme === 'cyber' || theme === 'gothic' || theme === 'crimson') {
    // Chamfered hex/prism cut corners
    const cut = Math.min(h * (theme === 'crimson' ? 0.5 : 0.42), w * 0.18);
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.lineTo(x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
    return;
  }

  if (theme === 'pixel') {
    // Stepped 8-bit pixel rectangle
    const step = Math.max(2, Math.round(Math.min(h * 0.24, w * 0.08)));
    ctx.beginPath();
    ctx.moveTo(x + step, y);
    ctx.lineTo(x + w - step, y);
    ctx.lineTo(x + w - step, y + step);
    ctx.lineTo(x + w, y + step);
    ctx.lineTo(x + w, y + h - step);
    ctx.lineTo(x + w - step, y + h - step);
    ctx.lineTo(x + w - step, y + h);
    ctx.lineTo(x + step, y + h);
    ctx.lineTo(x + step, y + h - step);
    ctx.lineTo(x, y + h - step);
    ctx.lineTo(x, y + step);
    ctx.lineTo(x + step, y + step);
    ctx.closePath();
    return;
  }

  const r =
    theme === 'ocean' || theme === 'citrus'
      ? Math.min(h * 0.48, w / 2)
      : theme === 'minimal'
        ? Math.min(h * 0.14, w / 2)
        : Math.min(h * 0.24, w / 2);

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
