import type {
  OsuHitObject,
  OsuTimingPoint,
  ParsedOsuBeatmap,
  Point2D,
} from '../types/rhythm';

const DEFAULT_COMBO_COLORS = [
  '#FF4D8D',
  '#38BDF8',
  '#FACC15',
  '#34D399',
];

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function evalBezier(controlPoints: Point2D[], t: number): Point2D {
  const pts = controlPoints.slice();
  const n = pts.length;
  for (let r = 1; r < n; r++) {
    for (let i = 0; i < n - r; i++) {
      pts[i] = lerpPoint(pts[i], pts[i + 1], t);
    }
  }
  return pts[0];
}

function sampleBezierSegment(segment: Point2D[]): Point2D[] {
  if (segment.length <= 1) return segment;
  if (segment.length === 2) return segment;
  let approxLen = 0;
  for (let i = 1; i < segment.length; i++) {
    approxLen += dist(segment[i - 1], segment[i]);
  }
  const steps = Math.max(8, Math.min(80, Math.ceil(approxLen / 6)));
  const out: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    out.push(evalBezier(segment, i / steps));
  }
  return out;
}

function samplePerfectCircle(p0: Point2D, p1: Point2D, p2: Point2D): Point2D[] {
  const d = 2 * (p0.x * (p1.y - p2.y) + p1.x * (p2.y - p0.y) + p2.x * (p0.y - p1.y));
  if (Math.abs(d) < 1e-4) {
    return [p0, p1, p2];
  }
  const ux =
    ((p0.x * p0.x + p0.y * p0.y) * (p1.y - p2.y) +
      (p1.x * p1.x + p1.y * p1.y) * (p2.y - p0.y) +
      (p2.x * p2.x + p2.y * p2.y) * (p0.y - p1.y)) /
    d;
  const uy =
    ((p0.x * p0.x + p0.y * p0.y) * (p2.x - p1.x) +
      (p1.x * p1.x + p1.y * p1.y) * (p0.x - p2.x) +
      (p2.x * p2.x + p2.y * p2.y) * (p1.x - p0.x)) /
    d;
  const center = { x: ux, y: uy };
  const radius = dist(center, p0);

  let a0 = Math.atan2(p0.y - uy, p0.x - ux);
  let a1 = Math.atan2(p1.y - uy, p1.x - ux);
  let a2 = Math.atan2(p2.y - uy, p2.x - ux);

  const normalize = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const na0 = normalize(a0);
  const na1 = normalize(a1);
  const na2 = normalize(a2);

  // Check if p1 is clockwise or counter-clockwise between p0 and p2
  const cw02 = (na2 - na0 + Math.PI * 2) % (Math.PI * 2);
  const cw01 = (na1 - na0 + Math.PI * 2) % (Math.PI * 2);

  let sweep = cw01 <= cw02 ? cw02 : -(Math.PI * 2 - cw02);
  const arcLen = Math.abs(sweep) * radius;
  const steps = Math.max(12, Math.min(90, Math.ceil(arcLen / 6)));
  const out: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = a0 + sweep * (i / steps);
    out.push({
      x: ux + Math.cos(angle) * radius,
      y: uy + Math.sin(angle) * radius,
    });
  }
  return out;
}

function buildSliderPath(
  start: Point2D,
  curveToken: string,
  pixelLength: number
): Point2D[] {
  const parts = curveToken.split('|');
  const curveType = parts[0];
  const rawPts: Point2D[] = [start];
  for (let i = 1; i < parts.length; i++) {
    const [xs, ys] = parts[i].split(':');
    const x = Number(xs);
    const y = Number(ys);
    if (!Number.isNaN(x) && !Number.isNaN(y)) {
      rawPts.push({ x, y });
    }
  }

  let polyline: Point2D[] = [];
  if (curveType === 'P' && rawPts.length === 3) {
    polyline = samplePerfectCircle(rawPts[0], rawPts[1], rawPts[2]);
  } else if (curveType === 'L') {
    polyline = rawPts;
  } else {
    // Bezier / Catmull segmented by repeated anchor points
    let segment: Point2D[] = [];
    for (let i = 0; i < rawPts.length; i++) {
      const pt = rawPts[i];
      if (
        segment.length > 0 &&
        Math.abs(pt.x - segment[segment.length - 1].x) < 0.01 &&
        Math.abs(pt.y - segment[segment.length - 1].y) < 0.01
      ) {
        const sampled = sampleBezierSegment(segment);
        if (polyline.length > 0) sampled.shift();
        polyline.push(...sampled);
        segment = [pt];
      } else {
        segment.push(pt);
      }
    }
    if (segment.length > 0) {
      const sampled = sampleBezierSegment(segment);
      if (polyline.length > 0) sampled.shift();
      polyline.push(...sampled);
    }
  }

  if (polyline.length < 2) {
    return [start, { x: start.x + 1, y: start.y }];
  }

  // Trim or extend polyline to exact pixelLength
  const trimmed: Point2D[] = [polyline[0]];
  let accumulated = 0;
  for (let i = 1; i < polyline.length; i++) {
    const prev = polyline[i - 1];
    const curr = polyline[i];
    const segLen = dist(prev, curr);
    if (segLen < 1e-4) continue;

    if (accumulated + segLen >= pixelLength) {
      const remain = pixelLength - accumulated;
      const ratio = remain / segLen;
      trimmed.push(lerpPoint(prev, curr, ratio));
      accumulated = pixelLength;
      break;
    } else {
      trimmed.push(curr);
      accumulated += segLen;
    }
  }

  // If shorter than pixelLength, extend last segment
  if (accumulated < pixelLength && trimmed.length >= 2) {
    const a = trimmed[trimmed.length - 2];
    const b = trimmed[trimmed.length - 1];
    const segLen = dist(a, b);
    if (segLen > 1e-4) {
      const remain = pixelLength - accumulated;
      trimmed[trimmed.length - 1] = {
        x: b.x + ((b.x - a.x) / segLen) * remain,
        y: b.y + ((b.y - a.y) / segLen) * remain,
      };
    }
  }

  return trimmed;
}

export function pointOnPolyline(pts: Point2D[], progress: number): Point2D {
  if (pts.length === 0) return { x: 256, y: 192 };
  if (pts.length === 1 || progress <= 0) return pts[0];
  if (progress >= 1) return pts[pts.length - 1];

  let total = 0;
  const segLens: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i]);
    segLens.push(d);
    total += d;
  }
  if (total < 1e-4) return pts[0];

  const target = total * progress;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (acc + len >= target) {
      const t = len > 0 ? (target - acc) / len : 0;
      return lerpPoint(pts[i], pts[i + 1], t);
    }
    acc += len;
  }
  return pts[pts.length - 1];
}

export function parseOsuBeatmap(osuText: string): ParsedOsuBeatmap {
  const lines = osuText.split(/\r?\n/);
  let section = '';

  let title = 'Untitled';
  let artist = 'Unknown Artist';
  let creator = 'Mapper';
  let version = 'Normal';
  let audioFilename = '';
  let backgroundFilename = '';
  let mode = 0;
  let hp = 5;
  let cs = 4;
  let ar = 9;
  let od = 8;
  let sliderMultiplier = 1.4;
  let sliderTickRate = 1;
  const comboColors: string[] = [];

  const timingPoints: OsuTimingPoint[] = [];
  const rawHitLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1);
      continue;
    }

    if (section === 'General') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === 'AudioFilename') audioFilename = v;
        if (k === 'Mode') mode = Number(v) || 0;
      }
    } else if (section === 'Metadata') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === 'TitleUnicode' && v) title = v;
        else if (k === 'Title' && title === 'Untitled') title = v;
        if (k === 'ArtistUnicode' && v) artist = v;
        else if (k === 'Artist' && artist === 'Unknown Artist') artist = v;
        if (k === 'Creator') creator = v;
        if (k === 'Version') version = v;
      }
    } else if (section === 'Difficulty') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = Number(line.slice(idx + 1).trim());
        if (!Number.isNaN(v)) {
          if (k === 'HPDrainRate') hp = v;
          if (k === 'CircleSize') cs = v;
          if (k === 'OverallDifficulty') od = v;
          if (k === 'ApproachRate') ar = v;
          if (k === 'SliderMultiplier') sliderMultiplier = v || 1.4;
          if (k === 'SliderTickRate') sliderTickRate = v || 1;
        }
      }
    } else if (section === 'Events') {
      if (!backgroundFilename && (line.startsWith('0,0,"') || line.startsWith('0, 0, "'))) {
        const match = line.match(/"([^"]+)"/);
        if (match) backgroundFilename = match[1];
      }
    } else if (section === 'Colours') {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k.startsWith('Combo')) {
          const rgb = v.split(',').map((n) => Number(n.trim()));
          if (rgb.length >= 3) {
            comboColors.push(`rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`);
          }
        }
      }
    } else if (section === 'TimingPoints') {
      const parts = line.split(',');
      if (parts.length >= 2) {
        const time = Number(parts[0]);
        const beatLength = Number(parts[1]);
        const meter = parts.length >= 3 ? Number(parts[2]) || 4 : 4;
        const uninherited = parts.length >= 7 ? Number(parts[6]) === 1 : beatLength > 0;
        const svMultiplier =
          !uninherited && beatLength < 0
            ? Math.max(0.1, Math.min(10, -100 / beatLength))
            : 1;
        timingPoints.push({
          time,
          beatLength,
          meter,
          uninherited,
          svMultiplier,
        });
      }
    } else if (section === 'HitObjects') {
      rawHitLines.push(line);
    }
  }

  timingPoints.sort((a, b) => a.time - b.time);

  const getTimingAt = (time: number) => {
    let beatLength = 500; // 120 BPM fallback
    let svMultiplier = 1;
    for (const tp of timingPoints) {
      if (tp.time > time + 1) break;
      if (tp.uninherited && tp.beatLength > 0) {
        beatLength = tp.beatLength;
        svMultiplier = 1;
      } else if (!tp.uninherited) {
        svMultiplier = tp.svMultiplier;
      }
    }
    return { beatLength, svMultiplier };
  };

  const activeColors = comboColors.length > 0 ? comboColors : DEFAULT_COMBO_COLORS;
  const hitObjects: OsuHitObject[] = [];
  let comboColorIdx = 0;
  let comboNum = 0;

  for (let i = 0; i < rawHitLines.length; i++) {
    const parts = rawHitLines[i].split(',');
    if (parts.length < 5) continue;

    const x = Math.max(0, Math.min(512, Number(parts[0]) || 256));
    const y = Math.max(0, Math.min(384, Number(parts[1]) || 192));
    const time = Number(parts[2]) || 0;
    const typeFlags = Number(parts[3]) || 1;
    const hitSound = Number(parts[4]) || 0;

    const newCombo = Boolean(typeFlags & 4) || i === 0;
    const colorSkip = (typeFlags >> 4) & 7;

    if (newCombo) {
      comboColorIdx = (comboColorIdx + 1 + colorSkip) % activeColors.length;
      comboNum = 1;
    } else {
      comboNum += 1;
    }

    if (typeFlags & 2) {
      // Slider
      const curveToken = parts[5] || `L|${x + 60}:${y}`;
      const slides = Math.max(1, Number(parts[6]) || 1);
      const pixelLength = Math.max(10, Number(parts[7]) || 80);

      const { beatLength, svMultiplier } = getTimingAt(time);
      const durationPerSlide =
        (pixelLength / (sliderMultiplier * 100 * svMultiplier)) * beatLength;
      const totalDuration = durationPerSlide * slides;
      const curvePoints = buildSliderPath({ x, y }, curveToken, pixelLength);

      // Compute slider ticks
      const ticks: { time: number; x: number; y: number }[] = [];
      const tickInterval = beatLength / Math.max(0.5, sliderTickRate);
      for (let s = 0; s < slides; s++) {
        const slideStart = time + s * durationPerSlide;
        const reverse = s % 2 === 1;
        for (let t = tickInterval; t < durationPerSlide - 15; t += tickInterval) {
          const tickTime = slideStart + t;
          if (ticks.length > 0 && Math.abs(tickTime - ticks[ticks.length - 1].time) < 5) continue;
          const frac = t / durationPerSlide;
          const pos = pointOnPolyline(curvePoints, reverse ? 1 - frac : frac);
          ticks.push({
            time: tickTime,
            x: pos.x,
            y: pos.y,
          });
        }
      }

      hitObjects.push({
        id: i,
        x,
        y,
        time,
        endTime: time + totalDuration,
        type: 'slider',
        newCombo,
        comboColorIndex: comboColorIdx,
        comboNumber: comboNum,
        hitSound,
        slides,
        pixelLength,
        curvePoints,
        ticks,
        durationPerSlide,
      });
    } else if (typeFlags & 8) {
      // Spinner
      const endTime = Math.max(time + 500, Number(parts[5]) || time + 1500);
      hitObjects.push({
        id: i,
        x: 256,
        y: 192,
        time,
        endTime,
        type: 'spinner',
        newCombo: true,
        comboColorIndex: comboColorIdx,
        comboNumber: 1,
        hitSound,
      });
    } else {
      // Circle
      hitObjects.push({
        id: i,
        x,
        y,
        time,
        endTime: time,
        type: 'circle',
        newCombo,
        comboColorIndex: comboColorIdx,
        comboNumber: comboNum,
        hitSound,
      });
    }
  }

  hitObjects.sort((a, b) => a.time - b.time || a.id - b.id);

  // Deduplicate identical stacked hit objects from merged/corrupt .osu files
  const cleanedObjects: OsuHitObject[] = [];
  for (const obj of hitObjects) {
    let isDup = false;
    for (let i = cleanedObjects.length - 1; i >= 0; i--) {
      const prev = cleanedObjects[i];
      if (obj.time - prev.time > 2) break;
      if (prev.type === obj.type && Math.hypot(prev.x - obj.x, prev.y - obj.y) < 4) {
        isDup = true;
        break;
      }
    }
    if (!isDup) {
      cleanedObjects.push({ ...obj, id: cleanedObjects.length });
    }
  }

  const lastEnd =
    cleanedObjects.length > 0 ? Math.max(...cleanedObjects.map((o) => o.endTime)) : 0;

  return {
    title,
    artist,
    creator,
    version,
    audioFilename,
    backgroundFilename,
    mode,
    hp,
    cs,
    ar,
    od,
    sliderMultiplier,
    sliderTickRate,
    comboColors: activeColors,
    timingPoints,
    hitObjects: cleanedObjects,
    durationMs: lastEnd + 2500,
  };
}

export function getApproachPreemptMs(ar: number): { preempt: number; fadeIn: number } {
  if (ar < 5) {
    const preempt = 1200 + (600 * (5 - ar)) / 5;
    const fadeIn = 800 + (400 * (5 - ar)) / 5;
    return { preempt, fadeIn };
  }
  if (ar === 5) return { preempt: 1200, fadeIn: 800 };
  const preempt = 1200 - (750 * (ar - 5)) / 5;
  const fadeIn = 800 - (500 * (ar - 5)) / 5;
  return { preempt, fadeIn };
}

export function getCircleRadiusOsuPx(cs: number): number {
  return 54.4 - 4.48 * cs;
}
