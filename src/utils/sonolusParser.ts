import type {
  ParsedSekaiChart,
  SekaiConnector,
  SekaiNote,
  SekaiNoteKind,
  SekaiSimLine,
} from '../types/rhythm';

interface SonolusEntity {
  archetype: string;
  name?: string;
  data?: Array<{
    name: string;
    value?: number;
    ref?: string;
  }>;
}

interface SonolusLevelData {
  bgmOffset?: number;
  entities?: SonolusEntity[];
}

function getVal(entity: SonolusEntity, key: string, fallback = 0): number {
  const item = entity.data?.find((d) => d.name === key);
  return item && typeof item.value === 'number' ? item.value : fallback;
}

function getRef(entity: SonolusEntity, key: string): string | undefined {
  const item = entity.data?.find((d) => d.name === key);
  return item?.ref;
}

function mapArchetypeToKind(arch: string): {
  kind: SekaiNoteKind;
  critical: boolean;
  isHead?: boolean;
  isTail?: boolean;
  isHidden?: boolean;
} | null {
  const a = arch.toLowerCase();

  if (a.includes('damage')) {
    return { kind: 'damage', critical: false };
  }

  const critical = a.includes('critical');
  const isFakeOrIgnored = a.includes('fake') || a.includes('ignore');

  if (a.includes('hidden') || a.includes('anchor') || isFakeOrIgnored) {
    if (a.includes('tick')) {
      return {
        kind: critical ? 'critical_slide_tick' : 'slide_tick',
        critical,
        isHidden: true,
      };
    }
    if (a.includes('tail') || a.includes('slideend')) {
      return {
        kind: critical ? 'critical_slide_end' : 'slide_end',
        critical,
        isTail: true,
        isHidden: true,
      };
    }
    if (a.includes('head') || a.includes('slidestart')) {
      return {
        kind: critical ? 'critical_slide_start' : 'slide_start',
        critical,
        isHead: true,
        isHidden: true,
      };
    }
    if (a.includes('flick')) {
      return {
        kind: critical ? 'critical_flick' : 'flick',
        critical,
        isHidden: true,
      };
    }
    if (a.includes('trace')) {
      return {
        kind: critical ? 'critical_trace' : 'trace',
        critical,
        isHidden: true,
      };
    }
    return {
      kind: critical ? 'critical_tap' : 'tap',
      critical,
      isHidden: true,
    };
  }

  if (a.includes('tick')) {
    return {
      kind: critical ? 'critical_slide_tick' : 'slide_tick',
      critical,
    };
  }

  if (a.includes('tail') || a.includes('slideend')) {
    if (a.includes('flick')) {
      return {
        kind: critical ? 'critical_slide_end_flick' : 'slide_end_flick',
        critical,
        isTail: true,
      };
    }
    if (a.includes('trace')) {
      return {
        kind: critical ? 'critical_trace' : 'trace',
        critical,
        isTail: true,
      };
    }
    return {
      kind: critical ? 'critical_slide_end' : 'slide_end',
      critical,
      isTail: true,
    };
  }

  if (a.includes('head') || a.includes('slidestart')) {
    if (a.includes('flick')) {
      return {
        kind: critical ? 'critical_flick' : 'flick',
        critical,
        isHead: true,
      };
    }
    if (a.includes('trace')) {
      return {
        kind: critical ? 'critical_trace' : 'trace',
        critical,
        isHead: true,
      };
    }
    return {
      kind: critical ? 'critical_slide_start' : 'slide_start',
      critical,
      isHead: true,
    };
  }

  if (a.includes('trace') && a.includes('flick')) {
    return {
      kind: critical ? 'critical_flick' : 'flick',
      critical,
    };
  }

  if (a.includes('trace')) {
    return {
      kind: critical ? 'critical_trace' : 'trace',
      critical,
    };
  }

  if (a.includes('flick')) {
    return {
      kind: critical ? 'critical_flick' : 'flick',
      critical,
    };
  }

  if (a.includes('tap')) {
    return {
      kind: critical ? 'critical_tap' : 'tap',
      critical,
    };
  }

  return null;
}

function mapEase(easeVal: number): 'linear' | 'in' | 'out' | 'inOut' {
  if (easeVal === 2) return 'in';
  if (easeVal === 3) return 'out';
  if (easeVal === 4) return 'inOut';
  return 'linear';
}

export function parseSonolusLevelData(rawData: SonolusLevelData): ParsedSekaiChart {
  const bgmOffsetMs = (rawData.bgmOffset || 0) * 1000;
  const entities = Array.isArray(rawData.entities) ? rawData.entities : [];

  // 1. Collect BPM changes
  const bpmChanges: { beat: number; bpm: number; timeMs: number }[] = [];
  for (const e of entities) {
    if (e.archetype === '#BPM_CHANGE') {
      bpmChanges.push({
        beat: getVal(e, '#BEAT', 0),
        bpm: Math.max(20, getVal(e, '#BPM', 120)),
        timeMs: 0,
      });
    }
  }
  if (bpmChanges.length === 0) {
    bpmChanges.push({ beat: 0, bpm: 120, timeMs: 0 });
  }
  bpmChanges.sort((a, b) => a.beat - b.beat);

  // Precalculate cumulative timeMs at each BPM change
  bpmChanges[0].timeMs = (bpmChanges[0].beat * 60000) / bpmChanges[0].bpm;
  for (let i = 1; i < bpmChanges.length; i++) {
    const prev = bpmChanges[i - 1];
    const curr = bpmChanges[i];
    curr.timeMs = prev.timeMs + ((curr.beat - prev.beat) * 60000) / prev.bpm;
  }

  const beatToMs = (beat: number): number => {
    let active = bpmChanges[0];
    for (const bc of bpmChanges) {
      if (bc.beat <= beat) active = bc;
      else break;
    }
    return active.timeMs + ((beat - active.beat) * 60000) / active.bpm + bgmOffsetMs;
  };

  // 2. Collect all Note entities and build lookup by entity.name AND index string
  const notes: SekaiNote[] = [];
  const noteByRef = new Map<string, { note: SekaiNote; easeVal: number; segmentKind: number }>();
  const attachedMeta: Array<{
    note: SekaiNote;
    attachHeadRef?: string;
    attachTailRef?: string;
  }> = [];

  // Build connector lookup first so attached ticks can resolve either Note or Connector refs
  const connectorEntityByRef = new Map<string, SonolusEntity>();
  entities.forEach((e, idx) => {
    if (e.archetype === 'Connector' || e.archetype.includes('SlideConnector')) {
      if (e.name) connectorEntityByRef.set(e.name, e);
      connectorEntityByRef.set(String(idx), e);
    }
  });

  entities.forEach((e, idx) => {
    const mapped = mapArchetypeToKind(e.archetype);
    if (!mapped) return;

    const beat = getVal(e, '#BEAT', -1);
    if (beat < 0) return;

    const lane = getVal(e, 'lane', 0);
    const size = Math.max(0.5, getVal(e, 'size', 1.5));
    const direction = getVal(e, 'direction', 0);
    const easeVal = getVal(e, 'connectorEase', 1);
    const segmentKind = getVal(e, 'segmentKind', 0);
    const archLower = e.archetype.toLowerCase();
    const attachHeadRef = getRef(e, 'attachHead');
    const attachTailRef = getRef(e, 'attachTail');
    const isAttached =
      getVal(e, 'isAttached', 0) === 1 ||
      archLower.includes('attached') ||
      Boolean(attachHeadRef && attachTailRef);

    const timeMs = beatToMs(beat);
    const id = e.name || `idx_${idx}`;

    const note: SekaiNote = {
      id,
      timeMs,
      beat,
      lane,
      size,
      kind: mapped.kind,
      critical: mapped.critical,
      flickDirection: direction,
      isHead: mapped.isHead,
      isTail: mapped.isTail,
      // Only pure transient/anchor entities are hidden; attached slide ticks must stay playable!
      isHidden: Boolean(mapped.isHidden),
    };

    if (isAttached && !mapped.isHidden) {
      attachedMeta.push({
        note,
        attachHeadRef,
        attachTailRef,
      });
    }

    notes.push(note);
    if (e.name) noteByRef.set(e.name, { note, easeVal, segmentKind });
    noteByRef.set(String(idx), { note, easeVal, segmentKind });
  });

  const evalEase = (t: number, ease: 'linear' | 'in' | 'out' | 'inOut') => {
    const x = Math.max(0, Math.min(1, t));
    if (ease === 'in') return x * x;
    if (ease === 'out') return 1 - (1 - x) * (1 - x);
    if (ease === 'inOut') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    return x;
  };

  // 3. Resolve attached tick coordinates & Connectors
  for (const item of attachedMeta) {
    let headEntry = item.attachHeadRef ? noteByRef.get(item.attachHeadRef) : undefined;
    let tailEntry = item.attachTailRef ? noteByRef.get(item.attachTailRef) : undefined;
    if ((!headEntry || !tailEntry) && item.attachHeadRef) {
      const connEnt = connectorEntityByRef.get(item.attachHeadRef);
      if (connEnt) {
        const ch = getRef(connEnt, 'head') || getRef(connEnt, 'start');
        const ct = getRef(connEnt, 'tail') || getRef(connEnt, 'end');
        if (ch && ct) {
          headEntry = noteByRef.get(ch);
          tailEntry = noteByRef.get(ct);
        }
      }
    }
    if (!headEntry || !tailEntry) continue;
    const span = tailEntry.note.beat - headEntry.note.beat;
    const rawFrac = span > 1e-6 ? (item.note.beat - headEntry.note.beat) / span : 0;
    const eased = evalEase(rawFrac, mapEase(headEntry.easeVal));
    item.note.lane = headEntry.note.lane + (tailEntry.note.lane - headEntry.note.lane) * eased;
    item.note.size = Math.max(
      0.5,
      headEntry.note.size + (tailEntry.note.size - headEntry.note.size) * eased
    );
  }

  const connectors: SekaiConnector[] = [];

  for (const e of entities) {
    if (e.archetype === 'Connector' || e.archetype.includes('SlideConnector')) {
      const headRef = getRef(e, 'head') || getRef(e, 'start');
      const tailRef = getRef(e, 'tail') || getRef(e, 'end');
      const segHeadRef = getRef(e, 'segmentHead') || headRef;
      const activeHeadRef = getRef(e, 'activeHead');
      if (!headRef || !tailRef) continue;

      const headEntry = noteByRef.get(headRef);
      const tailEntry = noteByRef.get(tailRef);
      const segHeadEntry = segHeadRef ? noteByRef.get(segHeadRef) : headEntry;
      if (!headEntry || !tailEntry) continue;

      const headArch = (entities.find((x) => x.name === headRef)?.archetype || '').toLowerCase();
      const tailArch = (entities.find((x) => x.name === tailRef)?.archetype || '').toLowerCase();
      const isFakeConn =
        headArch.includes('fake') ||
        tailArch.includes('fake') ||
        headArch.includes('ignore') ||
        tailArch.includes('ignore');

      const segmentKind = getVal(e, 'segmentKind', 0) || segHeadEntry?.segmentKind || 0;
      const isCrit =
        segmentKind === 2 ||
        (segHeadEntry ? segHeadEntry.note.critical : headEntry.note.critical);
      const isGuide =
        isFakeConn ||
        (e.archetype === 'Connector' &&
          !activeHeadRef &&
          !getRef(e, 'activeTail') &&
          segmentKind >= 3);

      connectors.push({
        headId: headEntry.note.id,
        tailId: tailEntry.note.id,
        headTimeMs: headEntry.note.timeMs,
        tailTimeMs: tailEntry.note.timeMs,
        headLane: headEntry.note.lane,
        headSize: headEntry.note.size,
        tailLane: tailEntry.note.lane,
        tailSize: tailEntry.note.size,
        ease: mapEase(headEntry.easeVal),
        critical: isCrit,
        isGuide,
      });
    }
  }

  // Filter out pure hidden anchors from active playable notes, keep visible notes
  const playableNotes = notes
    .filter((n) => !n.isHidden)
    .sort((a, b) => a.timeMs - b.timeMs);

  // 4. Compute SimLines (simultaneous notes within 2ms)
  const simLines: SekaiSimLine[] = [];
  for (let i = 0; i < playableNotes.length; i++) {
    const group: SekaiNote[] = [playableNotes[i]];
    let j = i + 1;
    while (j < playableNotes.length && Math.abs(playableNotes[j].timeMs - playableNotes[i].timeMs) <= 2) {
      group.push(playableNotes[j]);
      j++;
    }
    if (group.length >= 2) {
      const minLeft = Math.min(...group.map((n) => n.lane));
      const maxRight = Math.max(...group.map((n) => n.lane));
      if (maxRight - minLeft > 0.2) {
        simLines.push({
          timeMs: playableNotes[i].timeMs,
          leftEdge: minLeft,
          rightEdge: maxRight,
        });
      }
      i = j - 1;
    }
  }

  const maxTime = playableNotes.length > 0 ? playableNotes[playableNotes.length - 1].timeMs : 0;

  return {
    bgmOffsetMs,
    notes: playableNotes,
    connectors,
    simLines,
    durationMs: maxTime + 2500,
    bpm: bpmChanges[0].bpm,
  };
}

// Support local and official .sus (Sliding Universal Score) files for Project Sekai
export function parseSusChart(susText: string, extraOffsetSec = 0): ParsedSekaiChart {
  const lines = susText.split(/\r?\n/);
  let waveOffset = 0;
  const bpmMap = new Map<string, number>();
  let baseBpm = 120;

  interface RawSusEvent {
    measure: number;
    type: string;
    lane: number;
    channel: string;
    data: string;
  }
  const events: RawSusEvent[] = [];
  const measureBpmSteps = new Map<number, { frac: number; key: string }[]>();
  const measureBeats = new Map<number, number>();

  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith('#')) continue;

    const waveMatch = line.match(/^#WAVEOFFSET(?::\s*|\s+)"?([-\d.]+)"?/i);
    if (waveMatch) {
      waveOffset = Number(waveMatch[1]) || 0;
      continue;
    }

    const bpmDef = line.match(/^#BPM([0-9a-zA-Z]{2}):\s*([\d.]+)/i);
    if (bpmDef) {
      const val = Math.max(20, Number(bpmDef[2]) || 120);
      bpmMap.set(bpmDef[1].toUpperCase(), val);
      if (bpmMap.size === 1) baseBpm = val;
      continue;
    }

    const body = line.match(/^#(\d{3})([0-9a-zA-Z])([0-9a-zA-Z])([0-9a-zA-Z])?:\s*(.+)$/);
    if (!body) continue;

    const measure = Number(body[1]);
    const type = body[2];
    const laneChar = body[3];
    const channel = body[4] || '0';
    const data = body[5].trim().replace(/\s+/g, '');

    if (type === '0' && laneChar === '2') {
      const beats = Number(data);
      if (beats > 0 && Number.isFinite(beats)) {
        measureBeats.set(measure, beats);
      }
      continue;
    }

    if (type === '0' && laneChar === '8') {
      const steps: { frac: number; key: string }[] = measureBpmSteps.get(measure) || [];
      if (data.length <= 2) {
        steps.push({ frac: 0, key: data.toUpperCase() });
      } else {
        const pairs = Math.floor(data.length / 2);
        for (let i = 0; i < pairs; i++) {
          const tok = data.slice(i * 2, i * 2 + 2).toUpperCase();
          if (tok !== '00') {
            steps.push({ frac: i / pairs, key: tok });
          }
        }
      }
      steps.sort((a, b) => a.frac - b.frac);
      measureBpmSteps.set(measure, steps);
      continue;
    }

    events.push({
      measure,
      type,
      lane: parseInt(laneChar, 36) || 0,
      channel,
      data,
    });
  }

  interface MeasureBpmSeg {
    frac: number;
    timeMs: number;
    bpm: number;
  }
  const measureSegs = new Map<number, { beats: number; segs: MeasureBpmSeg[] }>();
  const maxMeasure = Math.max(
    10,
    ...events.map((e) => e.measure),
    ...measureBpmSteps.keys(),
    ...measureBeats.keys()
  );
  let currBpm = baseBpm;
  let currBeats = 4;
  const initialOffsetMs = (extraOffsetSec - waveOffset) * 1000;
  let currMs = initialOffsetMs;

  for (let m = 0; m <= maxMeasure + 2; m++) {
    const beatChange = measureBeats.get(m);
    if (beatChange && beatChange > 0) currBeats = beatChange;

    const steps = (measureBpmSteps.get(m) || []).filter((s) => bpmMap.has(s.key));
    const segs: MeasureBpmSeg[] = [];
    let prevFrac = 0;

    if (steps.length === 0 || steps[0].frac > 0) {
      segs.push({ frac: 0, timeMs: currMs, bpm: currBpm });
    }

    for (const s of steps) {
      if (s.frac > prevFrac) {
        currMs += ((s.frac - prevFrac) * currBeats * 60000) / currBpm;
        prevFrac = s.frac;
      }
      currBpm = bpmMap.get(s.key)!;
      if (segs.length > 0 && Math.abs(segs[segs.length - 1].frac - s.frac) < 1e-6) {
        segs[segs.length - 1].bpm = currBpm;
      } else {
        segs.push({ frac: s.frac, timeMs: currMs, bpm: currBpm });
      }
    }

    measureSegs.set(m, { beats: currBeats, segs });
    currMs += ((1 - prevFrac) * currBeats * 60000) / currBpm;
  }

  const measureFracToMs = (measure: number, frac: number): number => {
    const info = measureSegs.get(measure);
    if (!info || info.segs.length === 0) return initialOffsetMs;
    let active = info.segs[0];
    for (const seg of info.segs) {
      if (seg.frac <= frac + 1e-6) active = seg;
      else break;
    }
    return active.timeMs + ((frac - active.frac) * info.beats * 60000) / active.bpm;
  };

  const keyFor = (measure: number, frac: number, centerLane: number, size: number) =>
    `${measure}_${Math.round(frac * 19200)}_${Math.round(centerLane * 2)}_${Math.round(size * 2)}`;

  // Collect modifiers: directional flicks, ease, and type=1 tap overlays (exact + fuzzy list)
  interface SusType1Token {
    key: string;
    timeMs: number;
    lane: number;
    size: number;
    kind: number;
  }
  const flickMap = new Map<string, number>();
  const easeMap = new Map<string, 'linear' | 'in' | 'out' | 'inOut'>();
  const tapOverlay = new Map<string, { kind: number }>();
  const type1TokensByTime: SusType1Token[] = [];

  for (const ev of events) {
    if (ev.lane < 2 || ev.lane > 13) continue;
    const pairs = Math.floor(ev.data.length / 2);
    if (pairs <= 0) continue;

    for (let i = 0; i < pairs; i++) {
      const token = ev.data.slice(i * 2, i * 2 + 2);
      if (token === '00') continue;
      const nType = parseInt(token[0], 36);
      const width = Math.max(1, parseInt(token[1], 36) || 2);
      const frac = i / pairs;
      const timeMs = measureFracToMs(ev.measure, frac);
      const centerLane = ev.lane - 2 - 6 + width / 2;
      const size = width / 2;
      const k = keyFor(ev.measure, frac, centerLane, size);

      if (ev.type === '5') {
        if (nType === 1) flickMap.set(k, 0);
        else if (nType === 3) flickMap.set(k, -1);
        else if (nType === 4) flickMap.set(k, 1);
        else if (nType === 2) easeMap.set(k, 'in');
        else if (nType === 6) easeMap.set(k, 'out');
        else if (nType === 5) easeMap.set(k, 'inOut');
      } else if (ev.type === '1') {
        tapOverlay.set(k, { kind: nType });
        type1TokensByTime.push({ key: k, timeMs, lane: centerLane, size, kind: nType });
      }
    }
  }

  interface SlidePoint {
    nType: number; // 1 start, 2 end, 3 tick, 5 hidden curve point
    timeMs: number;
    lane: number;
    size: number;
    key: string;
    isGuide: boolean;
  }

  const slideChannels = new Map<string, SlidePoint[]>();
  const consumedKeys = new Set<string>();
  const playableSlideVertices: SlidePoint[] = [];
  const notes: SekaiNote[] = [];
  const connectors: SekaiConnector[] = [];
  let idCounter = 0;

  // First collect all slide points (type 3 playable slides, type 9 guide trails)
  for (const ev of events) {
    if (ev.type !== '3' && ev.type !== '9') continue;
    if (ev.lane < 2 || ev.lane > 13) continue;

    const pairs = Math.floor(ev.data.length / 2);
    if (pairs <= 0) continue;

    const chanKey = `${ev.type}_${ev.channel}`;
    const list = slideChannels.get(chanKey) || [];

    for (let i = 0; i < pairs; i++) {
      const token = ev.data.slice(i * 2, i * 2 + 2);
      if (token === '00') continue;
      const nType = parseInt(token[0], 36);
      const width = Math.max(1, parseInt(token[1], 36) || 2);
      const frac = i / pairs;
      const timeMs = measureFracToMs(ev.measure, frac);
      const centerLane = ev.lane - 2 - 6 + width / 2;
      const size = width / 2;
      const k = keyFor(ev.measure, frac, centerLane, size);

      const pt: SlidePoint = {
        nType,
        timeMs,
        lane: centerLane,
        size,
        key: k,
        isGuide: ev.type === '9',
      };
      list.push(pt);
      if (!pt.isGuide) {
        playableSlideVertices.push(pt);
      }
    }
    slideChannels.set(chanKey, list);
  }

  const findMatchingType1Overlay = (pt: SlidePoint): SusType1Token | undefined => {
    const exact = tapOverlay.get(pt.key);
    if (exact) {
      return { key: pt.key, timeMs: pt.timeMs, lane: pt.lane, size: pt.size, kind: exact.kind };
    }
    for (const tok of type1TokensByTime) {
      if (Math.abs(tok.timeMs - pt.timeMs) <= 2.5 && Math.abs(tok.lane - pt.lane) <= 0.1) {
        return tok;
      }
    }
    return undefined;
  };

  // Build slides and connectors per channel.
  // When a chain ends (2) and another starts (1) at the same timestamp on the same channel,
  // process intermediate points (3/5) -> end (2) -> start (1) so chains never clobber each other.
  const pointOrder = (nType: number) => (nType === 2 ? 1 : nType === 1 ? 2 : 0);

  for (const pts of slideChannels.values()) {
    pts.sort((a, b) =>
      Math.abs(a.timeMs - b.timeMs) > 0.25
        ? a.timeMs - b.timeMs
        : pointOrder(a.nType) - pointOrder(b.nType)
    );

    let activeChain: { pt: SlidePoint; id: string; critical: boolean }[] = [];

    for (const pt of pts) {
      const overlay = findMatchingType1Overlay(pt);
      const isCrit = overlay?.kind === 2 || overlay?.kind === 6;
      const flickDir = flickMap.get(pt.key);
      const hasFlick = flickDir !== undefined;
      const isTrace = overlay?.kind === 5 || overlay?.kind === 6;

      // Consume type=1 mirror anchors placed by SUS exporters on playable slide vertices (including nType=5 curve points!)
      if (!pt.isGuide && (pt.nType !== 5 || (!hasFlick && !isTrace))) {
        consumedKeys.add(pt.key);
        if (overlay) consumedKeys.add(overlay.key);
      }

      if (pt.nType === 1) {
        // Start a new slide chain
        const id = `sus_s_${idCounter++}`;
        const crit = isCrit;
        if (!pt.isGuide && !isTrace) {
          notes.push({
            id,
            timeMs: pt.timeMs,
            beat: (pt.timeMs / 60000) * baseBpm,
            lane: pt.lane,
            size: pt.size,
            kind: crit ? 'critical_slide_start' : 'slide_start',
            critical: crit,
            flickDirection: 0,
            isHead: true,
          });
        } else if (!pt.isGuide && isTrace) {
          notes.push({
            id,
            timeMs: pt.timeMs,
            beat: (pt.timeMs / 60000) * baseBpm,
            lane: pt.lane,
            size: pt.size,
            kind: crit ? 'critical_trace' : 'trace',
            critical: crit,
            flickDirection: 0,
            isHead: true,
          });
        }
        activeChain = [{ pt, id, critical: crit }];
      } else if (activeChain.length > 0) {
        const id = `sus_s_${idCounter++}`;
        const prev = activeChain[activeChain.length - 1];
        const chainCrit = prev.critical || isCrit;

        if (pt.nType === 3 && !pt.isGuide) {
          notes.push({
            id,
            timeMs: pt.timeMs,
            beat: (pt.timeMs / 60000) * baseBpm,
            lane: pt.lane,
            size: pt.size,
            kind: chainCrit ? 'critical_slide_tick' : 'slide_tick',
            critical: chainCrit,
            flickDirection: 0,
          });
        } else if (pt.nType === 2 && !pt.isGuide) {
          const endKind: SekaiNoteKind = hasFlick
            ? chainCrit
              ? 'critical_slide_end_flick'
              : 'slide_end_flick'
            : isTrace
              ? chainCrit
                ? 'critical_trace'
                : 'trace'
              : chainCrit
                ? 'critical_slide_end'
                : 'slide_end';
          notes.push({
            id,
            timeMs: pt.timeMs,
            beat: (pt.timeMs / 60000) * baseBpm,
            lane: pt.lane,
            size: pt.size,
            kind: endKind,
            critical: chainCrit,
            flickDirection: flickDir ?? 0,
            isTail: true,
          });
        }

        connectors.push({
          headId: prev.id,
          tailId: id,
          headTimeMs: prev.pt.timeMs,
          tailTimeMs: pt.timeMs,
          headLane: prev.pt.lane,
          headSize: prev.pt.size,
          tailLane: pt.lane,
          tailSize: pt.size,
          ease: easeMap.get(prev.pt.key) || 'linear',
          critical: chainCrit || pt.isGuide,
          isGuide: pt.isGuide,
        });

        if (pt.nType === 2) {
          activeChain = [];
        } else {
          activeChain.push({ pt, id, critical: chainCrit });
        }
      }
    }
  }

  const playableConnectors = connectors.filter((c) => !c.isGuide);
  const evalConnEase = (t: number, ease: 'linear' | 'in' | 'out' | 'inOut') => {
    const x = Math.max(0, Math.min(1, t));
    if (ease === 'in') return x * x;
    if (ease === 'out') return 1 - (1 - x) * (1 - x);
    if (ease === 'inOut') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    return x;
  };
  const overlapsPlayableSlideAt = (timeMs: number, centerLane: number, size: number) => {
    for (const pt of playableSlideVertices) {
      if (
        Math.abs(pt.timeMs - timeMs) <= 2.5 &&
        centerLane + size > pt.lane - pt.size + 0.05 &&
        centerLane - size < pt.lane + pt.size - 0.05
      ) {
        return true;
      }
    }
    for (const c of playableConnectors) {
      if (timeMs > c.headTimeMs + 3 && timeMs < c.tailTimeMs - 3) {
        const span = Math.max(1, c.tailTimeMs - c.headTimeMs);
        const eased = evalConnEase((timeMs - c.headTimeMs) / span, c.ease);
        const cLane = c.headLane + (c.tailLane - c.headLane) * eased;
        const cSize = c.headSize + (c.tailSize - c.headSize) * eased;
        if (
          centerLane + size > cLane - cSize + 0.15 &&
          centerLane - size < cLane + cSize - 0.15
        ) {
          return true;
        }
      }
    }
    return false;
  };

  // Add standalone tap / flick / critical / trace notes
  for (const ev of events) {
    if (ev.type !== '1') continue;
    if (ev.lane < 2 || ev.lane > 13) continue;

    const pairs = Math.floor(ev.data.length / 2);
    if (pairs <= 0) continue;

    for (let i = 0; i < pairs; i++) {
      const token = ev.data.slice(i * 2, i * 2 + 2);
      if (token === '00') continue;
      const nType = parseInt(token[0], 36);
      // nType 3 = hidden slide relay marker, 4 = skill/fever marker, 7/8 = ease/frictionless modifier
      if (nType === 3 || nType === 4 || nType === 7 || nType === 8) continue;
      const width = Math.max(1, parseInt(token[1], 36) || 2);
      const frac = i / pairs;
      const timeMs = measureFracToMs(ev.measure, frac);
      const centerLane = ev.lane - 2 - 6 + width / 2;
      const size = width / 2;
      const k = keyFor(ev.measure, frac, centerLane, size);

      if (consumedKeys.has(k)) continue;
      consumedKeys.add(k);

      const isCrit = nType === 2 || nType === 6;
      const isTrace = nType === 5 || nType === 6;
      const flickDir = flickMap.get(k);
      const hasFlick = flickDir !== undefined;

      // Skip stray non-flick/non-trace type=1 overlay markers duplicated onto active slides
      if (!hasFlick && !isTrace && overlapsPlayableSlideAt(timeMs, centerLane, size)) {
        continue;
      }

      let kind: SekaiNoteKind = 'tap';
      if (isTrace && !hasFlick) {
        kind = isCrit ? 'critical_trace' : 'trace';
      } else if (hasFlick) {
        kind = isCrit ? 'critical_flick' : 'flick';
      } else if (isCrit) {
        kind = 'critical_tap';
      }

      notes.push({
        id: `sus_${idCounter++}`,
        timeMs,
        beat: (timeMs / 60000) * baseBpm,
        lane: centerLane,
        size,
        kind,
        critical: isCrit,
        flickDirection: flickDir ?? 0,
      });
    }
  }

  notes.sort((a, b) => a.timeMs - b.timeMs);

  // Compute SimLines (simultaneous visible notes within 2ms)
  const simLines: SekaiSimLine[] = [];
  for (let i = 0; i < notes.length; i++) {
    const group: SekaiNote[] = [notes[i]];
    let j = i + 1;
    while (j < notes.length && Math.abs(notes[j].timeMs - notes[i].timeMs) <= 2) {
      group.push(notes[j]);
      j++;
    }
    if (group.length >= 2) {
      const minLeft = Math.min(...group.map((n) => n.lane));
      const maxRight = Math.max(...group.map((n) => n.lane));
      if (maxRight - minLeft > 0.2) {
        simLines.push({
          timeMs: notes[i].timeMs,
          leftEdge: minLeft,
          rightEdge: maxRight,
        });
      }
      i = j - 1;
    }
  }

  const maxTime = notes.length > 0 ? notes[notes.length - 1].timeMs : 0;

  return {
    bgmOffsetMs: Math.max(0, initialOffsetMs),
    notes,
    connectors,
    simLines,
    durationMs: maxTime + 2500,
    bpm: baseBpm,
  };
}
