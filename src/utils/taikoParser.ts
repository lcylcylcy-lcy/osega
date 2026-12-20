import type {
  ParsedTaikoBeatmap,
  TaikoNote,
  TaikoNoteKind,
  TaikoTimingPoint,
} from '../types/rhythm';

/**
 * Parses an `.osu` beatmap into a playable Taiko no Tatsujin beatmap.
 * Supports both native osu!taiko (`Mode: 1`) charts and graceful fallback
 * conversion of osu!standard (`Mode: 0`) beatmaps.
 */
export function parseTaikoBeatmap(osuText: string): ParsedTaikoBeatmap {
  const lines = osuText.split(/\r?\n/);
  let section = '';

  let title = 'Untitled';
  let artist = 'Unknown Artist';
  let creator = 'Mapper';
  let version = 'Oni';
  let audioFilename = '';
  let backgroundFilename = '';
  let mode = 0;
  let hp = 5;
  let od = 5;
  let sliderMultiplier = 1.4;

  const timingPoints: TaikoTimingPoint[] = [];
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
          if (k === 'OverallDifficulty') od = v;
          if (k === 'SliderMultiplier') sliderMultiplier = v || 1.4;
        }
      }
    } else if (section === 'Events') {
      if (!backgroundFilename && (line.startsWith('0,0,"') || line.startsWith('0, 0, "'))) {
        const match = line.match(/"([^"]+)"/);
        if (match) backgroundFilename = match[1];
      }
    } else if (section === 'TimingPoints') {
      const parts = line.split(',');
      if (parts.length >= 2) {
        const time = Number(parts[0]);
        const beatLength = Number(parts[1]);
        const meter = parts.length >= 3 ? Math.max(1, Number(parts[2]) || 4) : 4;
        const uninherited = parts.length >= 7 ? Number(parts[6]) === 1 : beatLength > 0;
        const svMultiplier =
          !uninherited && beatLength < 0
            ? Math.max(0.25, Math.min(4, -100 / beatLength))
            : 1;
        if (Number.isFinite(time) && Number.isFinite(beatLength)) {
          timingPoints.push({
            time,
            beatLength,
            meter,
            uninherited,
            svMultiplier,
          });
        }
      }
    } else if (section === 'HitObjects') {
      rawHitLines.push(line);
    }
  }

  timingPoints.sort((a, b) => a.time - b.time);

  // Estimate dominant BPM from first uninherited timing point
  const firstUninherited = timingPoints.find((tp) => tp.uninherited && tp.beatLength > 0);
  const baseBpm = firstUninherited ? Math.round(60000 / firstUninherited.beatLength) : 140;

  const getTimingAt = (time: number) => {
    let beatLength = firstUninherited?.beatLength || 428.5;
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

  const notes: TaikoNote[] = [];

  for (let i = 0; i < rawHitLines.length; i++) {
    const parts = rawHitLines[i].split(',');
    if (parts.length < 5) continue;

    const timeMs = Number(parts[2]) || 0;
    const typeFlags = Number(parts[3]) || 1;
    const hitSound = Number(parts[4]) || 0;
    const { beatLength, svMultiplier } = getTimingAt(timeMs);

    const isFinish = Boolean(hitSound & 4);
    const isKatSound = Boolean(hitSound & 2) || Boolean(hitSound & 8);

    if (typeFlags & 8) {
      // Spinner -> Balloon (氣球 / Denden)
      const endTimeMs = Math.max(timeMs + 600, Number(parts[5]) || timeMs + 1600);
      const durSec = (endTimeMs - timeMs) / 1000;
      const hitsRequired = Math.max(4, Math.min(48, Math.round(durSec * (3.6 + od * 0.25))));
      notes.push({
        id: i,
        timeMs,
        endTimeMs,
        kind: 'balloon',
        svMultiplier,
        hitsRequired,
      });
    } else if (typeFlags & 2) {
      // Slider -> Drumroll (連打)
      const slides = Math.max(1, Number(parts[6]) || 1);
      const pixelLength = Math.max(10, Number(parts[7]) || 80);
      const durationPerSlide =
        (pixelLength / (sliderMultiplier * 100 * svMultiplier)) * beatLength;
      const totalDuration = Math.max(180, durationPerSlide * slides);

      // In standard-mode fallback conversion, convert very short sliders into crisp single hits
      if (mode !== 1 && totalDuration < beatLength * 0.65) {
        const kind: TaikoNoteKind = isFinish
          ? isKatSound
            ? 'big_kat'
            : 'big_don'
          : isKatSound
            ? 'kat'
            : 'don';
        notes.push({
          id: i,
          timeMs,
          endTimeMs: timeMs,
          kind,
          svMultiplier,
        });
      } else {
        notes.push({
          id: i,
          timeMs,
          endTimeMs: timeMs + totalDuration,
          kind: isFinish ? 'big_drumroll' : 'drumroll',
          svMultiplier,
        });
      }
    } else {
      // Circle -> Don / Kat (red / blue)
      let isKat = isKatSound;
      if (mode !== 1 && !isKat && !isFinish) {
        // Fallback pattern variation when converting osu!std circles without whistles/claps
        const y = Number(parts[1]) || 192;
        if (y < 140) isKat = true;
      }
      const kind: TaikoNoteKind = isFinish
        ? isKat
          ? 'big_kat'
          : 'big_don'
        : isKat
          ? 'kat'
          : 'don';
      notes.push({
        id: i,
        timeMs,
        endTimeMs: timeMs,
        kind,
        svMultiplier,
      });
    }
  }

  notes.sort((a, b) => a.timeMs - b.timeMs || a.id - b.id);

  // Deduplicate ultra-close same-timestamp notes (including drumroll/balloon overlaps)
  const isRollOrBalloon = (k: TaikoNoteKind) =>
    k === 'drumroll' || k === 'big_drumroll' || k === 'balloon';
  const notePriority = (n: TaikoNote) => {
    if (n.kind === 'balloon') return 4;
    if (n.kind === 'big_drumroll') return 3;
    if (n.kind === 'drumroll') return 2;
    if (n.kind.startsWith('big_')) return 1;
    return 0;
  };
  const cleaned: TaikoNote[] = [];
  for (const n of notes) {
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.abs(n.timeMs - prev.timeMs) < 12) {
      const pPrev = notePriority(prev);
      const pCurr = notePriority(n);
      if (
        pCurr > pPrev ||
        (isRollOrBalloon(prev.kind) &&
          isRollOrBalloon(n.kind) &&
          pCurr === pPrev &&
          n.endTimeMs > prev.endTimeMs)
      ) {
        cleaned[cleaned.length - 1] = n;
      }
      continue;
    }
    cleaned.push(n);
  }
  cleaned.forEach((n, idx) => {
    n.id = idx;
  });

  const lastEnd = cleaned.length > 0 ? Math.max(...cleaned.map((n) => n.endTimeMs)) : 0;

  return {
    title,
    artist,
    creator,
    version,
    audioFilename,
    backgroundFilename,
    sourceMode: mode,
    hp,
    od,
    bpm: Math.max(40, Math.min(400, baseBpm || 140)),
    timingPoints,
    notes: cleaned,
    durationMs: lastEnd + 2400,
  };
}

/**
 * Returns precision Taiko timing windows (ms) scaled by OverallDifficulty:
 * 良 (Great): ±25ms ~ ±35ms
 * 可 (Good):  ±75ms ~ ±90ms
 * 不可 (Bad): ±110ms ~ ±125ms
 */
export function getTaikoHitWindows(od: number): {
  great: number; // 良 (300)
  good: number; // 可 (100)
  bad: number; // 不可 (Miss window if hit way too early/late)
} {
  const clamped = Math.max(0, Math.min(10, od));
  return {
    great: Math.round(35 - clamped * 1.0), // 35ms .. 25ms
    good: Math.round(90 - clamped * 1.5), // 90ms .. 75ms
    bad: Math.round(125 - clamped * 1.5), // 125ms .. 110ms
  };
}
