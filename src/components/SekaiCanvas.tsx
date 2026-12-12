import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, LogOut, Heart } from 'lucide-react';
import type {
  GameMods,
  ParsedSekaiChart,
  PlayResult,
  SekaiNote,
} from '../types/rhythm';
import { rhythmAudio } from '../utils/soundFx';
import { getSkinConfig, getSkinUiTheme } from '../utils/skins';
import {
  renderBurstsAndParticles,
  spawnHitEffect,
  type CanvasParticle,
  type HitBurst,
} from '../utils/hitEffects';
import {
  createAmbientParticles,
  renderAmbientThemeAtmosphere,
  resolveLoadedSkinImages,
  traceSekaiNotePath,
  type AmbientParticle,
  type LoadedSkinImages,
} from '../utils/skinCanvasHelpers';

interface SekaiCanvasProps {
  chart: ParsedSekaiChart;
  audioBuffer: AudioBuffer;
  title: string;
  artist: string;
  difficulty: string;
  coverUrl: string;
  mods: GameMods;
  onUpdateAudioOffset?: (nextOffsetMs: number) => void;
  onFinish: (result: PlayResult) => void;
  onExit: () => void;
}

type JudgementLabel = 'PERFECT' | 'GREAT' | 'GOOD' | 'BAD' | 'MISS';

interface PointerTouch {
  id: number;
  lane: number;
  prevLane: number;
  heldLaneMin: number;
  heldLaneMax: number;
  y: number;
  startY: number;
  startX: number;
  anchorX: number;
  anchorY: number;
  trailX: number;
  trailY: number;
  trailTime: number;
  lastX: number;
  lastY: number;
  lastMoveTime: number;
  downTimeMs: number;
  lastFlickHitMs: number;
  recentSwipeTimeMs: number;
  samples: Array<{ x: number; y: number; t: number }>;
  isKey?: boolean;
}

export const SekaiCanvas: React.FC<SekaiCanvasProps> = ({
  chart,
  audioBuffer,
  title,
  artist,
  difficulty,
  coverUrl,
  mods,
  onUpdateAudioOffset,
  onFinish,
  onExit,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orderedNotes = React.useMemo(
    () => [...chart.notes].sort((a, b) => a.timeMs - b.timeMs),
    [chart.notes]
  );
  const [paused, setPaused] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const pausedRef = useRef(false);
  const resumeCountdownRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const modsRef = useRef(mods);
  modsRef.current = mods;

  // Direct DOM refs for zero-React-rerender 120fps HUD updates
  const scoreTextRef = useRef<HTMLSpanElement | null>(null);
  const scoreDeltaRef = useRef<HTMLSpanElement | null>(null);
  const scoreBarRef = useRef<HTMLDivElement | null>(null);
  const rankBadgeRef = useRef<HTMLSpanElement | null>(null);
  const lifeTextRef = useRef<HTMLSpanElement | null>(null);
  const lifeBarRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rawAnchorCtxTimeRef = useRef(0);
  const rawAnchorSongMsRef = useRef(-1500);
  const pauseRawMsRef = useRef(-1500);
  const smoothRawMsRef = useRef(-1500);
  const smoothLastNowRef = useRef(0);
  const smoothActiveRef = useRef(false);
  const audioScheduledRef = useRef(false);
  const finishedRef = useRef(false);

  const canvasRectRef = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const stageCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageCacheKeyRef = useRef('');
  const pGradCacheRef = useRef<{ jSize: number; grad: CanvasGradient } | null>(null);

  const judgedNotesRef = useRef<Set<string>>(new Set());
  const scanCursorRef = useRef(0);
  const pointersRef = useRef<Map<number, PointerTouch>>(new Map());
  const pendingFlickSwipesRef = useRef<
    Array<{ laneMin: number; laneMax: number; swipeSongMs: number; expiresSongMs: number; isHeld: boolean }>
  >([]);
  const frameTouchSnapshotsRef = useRef<Array<{ laneMin: number; laneMax: number; timeMs: number }>>([]);
  const laneFlashesRef = useRef<Map<number, { timeMs: number; color: string }>>(new Map());
  const burstsRef = useRef<HitBurst[]>([]);
  const particlesRef = useRef<CanvasParticle[]>([]);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const ambientRef = useRef<AmbientParticle[]>(createAmbientParticles(30));
  const customSkinImgsRef = useRef<LoadedSkinImages>({
    tap: null,
    critical: null,
    flick: null,
    slide: null,
    background: null,
  });
  const stageGeomRef = useRef({
    cx: 200,
    topY: 0,
    judgeY: 500,
    bottomHalfW: 180,
    topHalfW: 14,
  });

  const maxPossibleScore = Math.max(10000, orderedNotes.length * 1100);

  const statsRef = useRef({
    score: 0,
    lastDelta: 0,
    lastDeltaTime: -9999,
    combo: 0,
    maxCombo: 0,
    hp: 1000,
    perfect: 0,
    great: 0,
    good: 0,
    bad: 0,
    miss: 0,
    lastJudge: '' as JudgementLabel | '',
    lastJudgeTiming: '' as 'FAST' | 'LATE' | '',
    lastJudgeTime: -9999,
    lastComboTime: -9999,
    lastJudgeColor: '#A5F3FC',
    milestoneText: '',
    milestoneTime: -9999,
  });

  const skin = getSkinConfig(mods.skinId);

  useEffect(() => {
    customSkinImgsRef.current = resolveLoadedSkinImages(skin.assets, () => {
      customSkinImgsRef.current = resolveLoadedSkinImages(skin.assets);
    });
  }, [skin]);

  useEffect(() => {
    rhythmAudio.soundPack = mods.soundPack;
  }, [mods.soundPack]);

  useEffect(() => {
    const fallbackSrc = `${import.meta.env.BASE_URL}src/assets/images/rhythm_stage_bg_1796913686639.jpg`;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      bgImgRef.current = img;
    };
    img.onerror = () => {
      if (img.src !== fallbackSrc && !img.src.endsWith(fallbackSrc)) {
        img.src = fallbackSrc;
      }
    };
    img.src = coverUrl || fallbackSrc;
  }, [coverUrl]);

  const stopAudio = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    audioScheduledRef.current = false;
    smoothActiveRef.current = false;
  };

  const getInitialAudioStartMs = () => {
    const firstNoteMs = orderedNotes.length > 0 ? orderedNotes[0].timeMs : 0;
    if (chart.bgmOffsetMs > 3000 && firstNoteMs > 3500) {
      return Math.max(0, Math.min(chart.bgmOffsetMs - 1500, firstNoteMs - 2000));
    }
    return 0;
  };

  const getHardwareRawMs = (ctx: AudioContext) => {
    if (pausedRef.current || !audioScheduledRef.current || ctx.state !== 'running') {
      return pauseRawMsRef.current;
    }
    return (
      rawAnchorSongMsRef.current +
      (ctx.currentTime - rawAnchorCtxTimeRef.current) * 1000 * modsRef.current.speedMultiplier
    );
  };

  const getLiveRawMs = (ctx: AudioContext) => {
    if (pausedRef.current || !audioScheduledRef.current || ctx.state !== 'running') {
      return pauseRawMsRef.current;
    }
    if (smoothActiveRef.current) {
      const elapsed = Math.max(0, Math.min(32, performance.now() - smoothLastNowRef.current));
      return smoothRawMsRef.current + elapsed * modsRef.current.speedMultiplier;
    }
    return getHardwareRawMs(ctx);
  };

  const getCurrentSongMs = () => {
    const ctx = rhythmAudio.ensureContext();
    return getLiveRawMs(ctx) - modsRef.current.audioOffsetMs;
  };

  const schedulePlaybackFrom = (rawFromMs: number) => {
    stopAudio();
    pauseRawMsRef.current = rawFromMs;
    smoothRawMsRef.current = rawFromMs;
    smoothActiveRef.current = false;
    const ctx = rhythmAudio.ensureContext();
    if (!rhythmAudio.bgmGain) return;

    const initialAudioMs = getInitialAudioStartMs();
    const speed = modsRef.current.speedMultiplier;

    if (ctx.state !== 'running') {
      setNeedsAudioUnlock(true);
      void ctx
        .resume()
        .then(() => {
          if (
            ctx.state === 'running' &&
            !pausedRef.current &&
            !finishedRef.current &&
            !audioScheduledRef.current
          ) {
            setNeedsAudioUnlock(false);
            schedulePlaybackFrom(pauseRawMsRef.current);
          }
        })
        .catch(() => {});
      return;
    }

    setNeedsAudioUnlock(false);

    if (rawFromMs < initialAudioMs) {
      const leadMs = initialAudioMs - rawFromMs;
      const delaySec = Math.max(0.02, leadMs / (1000 * speed));
      const whenCtx = ctx.currentTime + delaySec;
      const offsetSec = Math.max(0, initialAudioMs / 1000);

      if (offsetSec < audioBuffer.duration) {
        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        src.playbackRate.value = speed;
        src.connect(rhythmAudio.bgmGain);
        src.start(whenCtx, offsetSec);
        sourceNodeRef.current = src;
      }

      rawAnchorCtxTimeRef.current = whenCtx;
      rawAnchorSongMsRef.current = initialAudioMs;
      audioScheduledRef.current = true;
      return;
    }

    const lookaheadSec = 0.02;
    const targetRawMs = rawFromMs + lookaheadSec * 1000 * speed;
    const offsetSec = Math.max(0, targetRawMs / 1000);
    const whenCtx = ctx.currentTime + lookaheadSec;

    if (offsetSec < audioBuffer.duration) {
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.playbackRate.value = speed;
      src.connect(rhythmAudio.bgmGain);
      src.start(whenCtx, offsetSec);
      sourceNodeRef.current = src;
    }

    rawAnchorCtxTimeRef.current = whenCtx;
    rawAnchorSongMsRef.current = targetRawMs;
    audioScheduledRef.current = true;
  };

  const clearResumeCountdown = () => {
    if (resumeTimerRef.current !== null) {
      window.clearInterval(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    resumeCountdownRef.current = null;
    setResumeCountdown(null);
  };

  const resetAndStart = () => {
    clearResumeCountdown();
    stopAudio();
    const initialAudioMs = getInitialAudioStartMs();
    const firstNoteMs = orderedNotes.length > 0 ? orderedNotes[0].timeMs : 0;
    const startRawMs = Math.min(initialAudioMs, firstNoteMs) - 1500;
    statsRef.current = {
      score: 0,
      lastDelta: 0,
      lastDeltaTime: -9999,
      combo: 0,
      maxCombo: 0,
      hp: 1000,
      perfect: 0,
      great: 0,
      good: 0,
      bad: 0,
      miss: 0,
      lastJudge: '',
      lastJudgeTiming: '',
      lastJudgeTime: -9999,
      lastComboTime: -9999,
      lastJudgeColor: '#A5F3FC',
      milestoneText: '',
      milestoneTime: -9999,
    };
    judgedNotesRef.current.clear();
    scanCursorRef.current = 0;
    pointersRef.current.clear();
    pendingFlickSwipesRef.current = [];
    frameTouchSnapshotsRef.current = [];
    laneFlashesRef.current.clear();
    burstsRef.current = [];
    particlesRef.current = [];
    pauseRawMsRef.current = startRawMs;
    rawAnchorSongMsRef.current = startRawMs;
    finishedRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    schedulePlaybackFrom(startRawMs);
  };

  const togglePause = () => {
    if (finishedRef.current) return;
    if (resumeCountdownRef.current !== null) {
      clearResumeCountdown();
      pausedRef.current = true;
      setPaused(true);
      return;
    }
    if (!pausedRef.current) {
      const ctx = rhythmAudio.ensureContext();
      pauseRawMsRef.current = getLiveRawMs(ctx);
      pausedRef.current = true;
      setPaused(true);
      stopAudio();
    } else {
      rhythmAudio.ensureContext();
      setPaused(false);
      pausedRef.current = true;
      let step = 3;
      resumeCountdownRef.current = step;
      setResumeCountdown(step);
      rhythmAudio.playCountdownBeep(false);
      resumeTimerRef.current = window.setInterval(() => {
        step -= 1;
        if (step >= 1) {
          resumeCountdownRef.current = step;
          setResumeCountdown(step);
          rhythmAudio.playCountdownBeep(false);
        } else {
          clearResumeCountdown();
          if (!finishedRef.current) {
            pausedRef.current = false;
            rhythmAudio.playCountdownBeep(true);
            schedulePlaybackFrom(pauseRawMsRef.current);
          }
        }
      }, 720);
    }
  };

  const finishGame = (cleared: boolean) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    stopAudio();
    const s = statsRef.current;
    const total = s.perfect + s.great + s.good + s.bad + s.miss;
    const acc =
      total > 0
        ? ((s.perfect + s.great * 0.7 + s.good * 0.4 + s.bad * 0.2) / total) * 100
        : 100;
    let grade: PlayResult['grade'] = 'D';
    if (s.great + s.good + s.bad + s.miss === 0 && s.perfect > 0) grade = 'SS';
    else if (acc >= 93 && s.miss === 0) grade = 'S';
    else if (acc >= 85) grade = 'A';
    else if (acc >= 75) grade = 'B';
    else if (acc >= 65) grade = 'C';

    onFinish({
      id: `sekai_${Date.now()}`,
      engine: 'sekai',
      title,
      artist,
      difficulty,
      coverUrl,
      score: Math.round(s.score),
      maxCombo: s.maxCombo,
      accuracy: Number(acc.toFixed(2)),
      grade,
      perfect: s.perfect,
      great: s.great,
      good: s.good,
      bad: s.bad,
      miss: s.miss,
      cleared,
      autoPlay: mods.autoPlay,
      playedAt: Date.now(),
    });
  };

  const getNoteLane = (note: SekaiNote) => (mods.mirror ? -note.lane : note.lane);

  const applyJudgement = (
    note: SekaiNote,
    label: JudgementLabel,
    songMs: number,
    deltaMs = 0
  ) => {
    judgedNotesRef.current.add(note.id);
    const s = statsRef.current;
    s.lastJudge = label;
    s.lastJudgeTime = songMs;
    s.lastJudgeTiming =
      label !== 'PERFECT' && label !== 'MISS' && Math.abs(deltaMs) > 25
        ? deltaMs > 0
          ? 'FAST'
          : 'LATE'
        : '';

    const critMult = note.critical ? 2 : 1;
    const lane = getNoteLane(note);
    const { cx, judgeY, bottomHalfW } = stageGeomRef.current;
    const hitX = cx + (lane / 6) * bottomHalfW;
    const notePxWidth = Math.max(30, (note.size / 6) * bottomHalfW * 2);

    let burstColor = skin.sekai.tapFill;
    if (note.critical) burstColor = skin.sekai.critFill;
    else if (note.kind.includes('flick')) burstColor = skin.sekai.flickFill;
    else if (note.kind.includes('slide')) burstColor = skin.sekai.slideFill;

    let added = 0;
    if (label === 'PERFECT') {
      s.perfect++;
      s.combo++;
      s.lastComboTime = songMs;
      added = Math.round(1000 * critMult * (1 + Math.min(1, s.combo / 100) * 0.1));
      s.score += added;
      s.hp = Math.min(1000, s.hp + 12);
      s.lastJudgeColor = note.critical ? '#FDE047' : '#A5F3FC';
      spawnHitEffect(
        mods.hitEffectId,
        burstsRef.current,
        particlesRef.current,
        hitX,
        judgeY,
        burstColor,
        note.critical,
        songMs,
        notePxWidth
      );
      const nLeft = lane - note.size;
      const nRight = lane + note.size;
      for (let sub = 0; sub < 12; sub++) {
        const sL = -6 + sub;
        const sR = sL + 1;
        if (sR > nLeft + 0.08 && sL < nRight - 0.08) {
          laneFlashesRef.current.set(sub, { timeMs: songMs, color: burstColor });
        }
      }
    } else if (label === 'GREAT') {
      s.great++;
      s.combo++;
      s.lastComboTime = songMs;
      added = Math.round(700 * critMult);
      s.score += added;
      s.hp = Math.min(1000, s.hp + 6);
      s.lastJudgeColor = '#F472B6';
      spawnHitEffect(
        mods.hitEffectId,
        burstsRef.current,
        particlesRef.current,
        hitX,
        judgeY,
        '#F472B6',
        false,
        songMs,
        notePxWidth * 0.85
      );
      const nLeft = lane - note.size;
      const nRight = lane + note.size;
      for (let sub = 0; sub < 12; sub++) {
        const sL = -6 + sub;
        const sR = sL + 1;
        if (sR > nLeft + 0.08 && sL < nRight - 0.08) {
          laneFlashesRef.current.set(sub, { timeMs: songMs, color: '#F472B6' });
        }
      }
    } else if (label === 'GOOD') {
      s.good++;
      s.combo = 0;
      added = Math.round(400 * critMult);
      s.score += added;
      s.lastJudgeColor = '#38BDF8';
      spawnHitEffect(
        mods.hitEffectId,
        burstsRef.current,
        particlesRef.current,
        hitX,
        judgeY,
        '#38BDF8',
        false,
        songMs,
        notePxWidth * 0.65
      );
    } else if (label === 'BAD') {
      s.bad++;
      s.combo = 0;
      s.hp = Math.max(0, s.hp - 40);
      s.lastJudgeColor = '#94A3B8';
    } else {
      s.miss++;
      s.combo = 0;
      s.hp = Math.max(0, s.hp - 80);
      s.lastJudgeColor = '#F43F5E';
    }

    if (added > 0) {
      s.lastDelta = added;
      s.lastDeltaTime = songMs;
    }

    if (s.combo > 0 && s.combo % 100 === 0) {
      s.milestoneText = `${s.combo} COMBO!`;
      s.milestoneTime = songMs;
    }

    s.maxCombo = Math.max(s.maxCombo, s.combo);

    if (label === 'MISS') {
      rhythmAudio.playMiss();
    } else if (note.kind.includes('flick')) {
      rhythmAudio.playSekaiFlick(note.critical);
    } else if (note.kind.includes('tick') || note.kind.includes('trace')) {
      rhythmAudio.playTick();
    } else {
      rhythmAudio.playSekaiTap(note.critical);
    }
  };

  const checkTouchHits = (
    laneMin: number,
    laneMax: number,
    isFlickEvent: boolean,
    songMs: number,
    isHeldPointer = false
  ): { hit: boolean; hitFlick: boolean } => {
    if (mods.autoPlay || pausedRef.current) return { hit: false, hitFlick: false };
    const windowMax = isFlickEvent ? 210 : 180;
    const tapCenter = (laneMin + laneMax) * 0.5;
    let hit = false;
    let hitFlick = false;

    // Independently consume any overlapping trace / slide_tick in the immediate window
    // so fast taps (<1 frame) or simultaneous tap+trace chords never eat traces/ticks.
    for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
      const note = orderedNotes[i];
      if (judgedNotesRef.current.has(note.id)) continue;
      const dt = note.timeMs - songMs;
      if (dt > 95) break;
      if (dt < -95) continue;
      const isTickOrTrace = note.kind.includes('tick') || note.kind.includes('trace');
      if (!isTickOrTrace) continue;
      const nLane = getNoteLane(note);
      const halfW = note.size + 1.85;
      if (laneMax < nLane - halfW || laneMin > nLane + halfW) continue;
      applyJudgement(note, 'PERFECT', songMs, 0);
      hit = true;
    }

    if (isFlickEvent) {
      // Collect matching flick notes without premature GREAT/BAD traps:
      // For held pointers, slide_end_flicks, or flicks immediately following a hold (<=260ms after connector tail),
      // require dt <= 86ms (strictly inside PERFECT <= 92ms) so slight early swipes wait 1-2 frames via swipe buffer instead of scoring early GREAT.
      const flickCandidates: Array<{ note: SekaiNote; dt: number; laneDist: number }> = [];
      for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
        const note = orderedNotes[i];
        if (judgedNotesRef.current.has(note.id)) continue;
        const dt = note.timeMs - songMs;
        if (dt > windowMax) break;
        if (dt < -windowMax) continue;
        if (!note.kind.includes('flick')) continue;

        const isSlideEndFlick =
          note.kind === 'slide_end_flick' || note.kind === 'critical_slide_end_flick';
        const isPostHoldFlick =
          !isSlideEndFlick &&
          chart.connectors.some(
            (c) =>
              !c.isGuide &&
              c.tailTimeMs <= note.timeMs + 25 &&
              note.timeMs - c.tailTimeMs <= 260
          );
        const maxEarlyMs =
          isSlideEndFlick || isPostHoldFlick ? 86 : isHeldPointer ? 88 : 135;
        if (dt > maxEarlyMs) continue;

        const nLane = getNoteLane(note);
        const halfW = note.size + (isSlideEndFlick ? 2.45 : 2.15);
        if (laneMax < nLane - halfW || laneMin > nLane + halfW) continue;

        flickCandidates.push({ note, dt, laneDist: Math.abs(tapCenter - nLane) });
      }

      if (flickCandidates.length > 0) {
        const earliestTime = flickCandidates[0].note.timeMs;
        for (const cand of flickCandidates) {
          // Only judge multiple flicks in one swipe if they are simultaneous (chord <= 26ms)
          if (cand.note.timeMs - earliestTime > 26) break;
          const absDt = Math.abs(cand.dt);
          let label: JudgementLabel = 'BAD';
          if (absDt <= 92) label = 'PERFECT';
          else if (absDt <= 148) label = 'GREAT';
          else if (absDt <= 195) label = 'GOOD';
          applyJudgement(cand.note, label, songMs, cand.dt);
          hit = true;
          hitFlick = true;
        }
      }
      return { hit, hitFlick };
    }

    // For discrete taps/downs: evaluate each note independently.
    // Prioritize: (1) EARLIEST unjudged note in time for streams/jacks (>24ms apart) so later notes NEVER steal earlier ones,
    // (2) direct hitbox over edge forgiveness, and (3) closest lane distance for simultaneous chords (<=24ms apart).
    // Never let pointerdown prematurely consume slide_end releases or stray >130ms early taps eat upcoming notes as BAD.
    interface TapCandidate {
      note: SekaiNote;
      dt: number;
      laneDist: number;
      inDirectBody: boolean;
    }
    let best: TapCandidate | null = null;

    for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
      const note = orderedNotes[i];
      if (judgedNotesRef.current.has(note.id)) continue;
      const dt = note.timeMs - songMs;
      if (dt > windowMax) break;
      if (dt < -168) continue;
      if (note.kind === 'damage') continue;
      if (note.kind.includes('flick')) continue;
      if (note.kind.includes('tick') || note.kind.includes('trace')) continue;
      if (note.kind === 'slide_end' || note.kind === 'critical_slide_end') continue;

      const isSlideHead = note.kind === 'slide_start' || note.kind === 'critical_slide_start';
      const maxEarly = isSlideHead ? 145 : 130;
      if (dt > maxEarly) continue;

      const nLane = getNoteLane(note);
      const halfW = note.size + (isSlideHead ? 1.4 : 1.2);
      if (laneMax < nLane - halfW || laneMin > nLane + halfW) continue;

      const laneDist = Math.abs(tapCenter - nLane);
      const inDirectBody =
        laneMax >= nLane - (note.size + 0.45) && laneMin <= nLane + (note.size + 0.45);
      const cand: TapCandidate = { note, dt, laneDist, inDirectBody };

      if (!best) {
        best = cand;
        continue;
      }
      const timeGap = cand.note.timeMs - best.note.timeMs;
      if (Math.abs(timeGap) > 24) {
        if (timeGap < 0) best = cand;
      } else if (cand.inDirectBody !== best.inDirectBody) {
        if (cand.inDirectBody) best = cand;
      } else if (
        cand.laneDist < best.laneDist - 0.05 ||
        (Math.abs(cand.laneDist - best.laneDist) <= 0.05 &&
          Math.abs(cand.dt) < Math.abs(best.dt))
      ) {
        best = cand;
      }
    }

    if (best) {
      const absDt = Math.abs(best.dt);
      let label: JudgementLabel = 'BAD';
      if (absDt <= 64) label = 'PERFECT';
      else if (absDt <= 104) label = 'GREAT';
      else if (absDt <= 138) label = 'GOOD';
      applyJudgement(best.note, label, songMs, best.dt);
      hit = true;
    }

    return { hit, hitFlick };
  };

  // Safety net when a mobile touch lifts straight off a slide_end_flick without firing pointermove
  const tryLiftSlideEndFlick = (
    laneMin: number,
    laneMax: number,
    songMs: number,
    ptr?: PointerTouch
  ) => {
    if (mods.autoPlay || pausedRef.current) return;
    const heldMin = ptr ? Math.min(laneMin, ptr.heldLaneMin) : laneMin;
    const heldMax = ptr ? Math.max(laneMax, ptr.heldLaneMax) : laneMax;
    for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
      const note = orderedNotes[i];
      if (judgedNotesRef.current.has(note.id)) continue;
      const dt = note.timeMs - songMs;
      if (dt > 110) break;
      if (dt < -195) continue;
      if (note.kind !== 'slide_end_flick' && note.kind !== 'critical_slide_end_flick') continue;
      const nLane = getNoteLane(note);
      const halfW = note.size + 2.4;
      if (heldMax >= nLane - halfW && heldMin <= nLane + halfW) {
        const absDt = Math.abs(dt);
        // If user flicked+lifted right near the hold tail, grant PERFECT inside 98ms
        const label: JudgementLabel =
          absDt <= 98 ? 'PERFECT' : absDt <= 150 ? 'GREAT' : 'GOOD';
        applyJudgement(note, label, songMs, dt);
        return;
      }
    }
  };

  const checkReleaseHits = (
    laneMin: number,
    laneMax: number,
    songMs: number,
    ptr?: PointerTouch
  ) => {
    if (mods.autoPlay || pausedRef.current) return;
    const windowEarly = 220;
    const windowLate = 200;
    const releaseCenter = (laneMin + laneMax) * 0.5;
    const heldMin = ptr ? Math.min(laneMin, ptr.heldLaneMin) : laneMin;
    const heldMax = ptr ? Math.max(laneMax, ptr.heldLaneMax) : laneMax;

    let bestNote: SekaiNote | null = null;
    let bestDt = 0;
    let bestScore = Infinity;

    for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
      const note = orderedNotes[i];
      if (judgedNotesRef.current.has(note.id)) continue;
      const dt = note.timeMs - songMs;
      if (dt > windowEarly) break;
      if (dt < -windowLate) continue;

      if (note.kind !== 'slide_end' && note.kind !== 'critical_slide_end') continue;

      const nLane = getNoteLane(note);
      const strictHalfW = note.size + 2.1;
      const directOverlap = laneMax >= nLane - strictHalfW && laneMin <= nLane + strictHalfW;
      const recentPathOverlap = heldMax >= nLane - (note.size + 2.25) && heldMin <= nLane + (note.size + 2.25);

      let fallbackForgiveness = false;
      if (!directOverlap && !recentPathOverlap && Math.abs(dt) <= 185) {
        const wideHalfW = note.size + 2.75;
        if (heldMax >= nLane - wideHalfW && heldMin <= nLane + wideHalfW) {
          let heldByOther = false;
          for (const other of pointersRef.current.values()) {
            if (ptr && other.id === ptr.id) continue;
            if (Math.abs(other.lane - nLane) <= note.size + 1.1) {
              heldByOther = true;
              break;
            }
          }
          fallbackForgiveness = !heldByOther;
        }
      }

      if (!directOverlap && !recentPathOverlap && !fallbackForgiveness) continue;

      const laneDist = Math.abs(releaseCenter - nLane);
      const score = Math.abs(dt) + laneDist * 16 + (directOverlap ? 0 : 28);
      if (score < bestScore) {
        bestScore = score;
        bestNote = note;
        bestDt = dt;
      }
    }

    if (bestNote) {
      const absDt = Math.abs(bestDt);
      let label: JudgementLabel = 'GOOD';
      if (absDt <= 95) label = 'PERFECT';
      else if (absDt <= 155) label = 'GREAT';
      applyJudgement(bestNote, label, songMs, bestDt);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const syncRect = () => {
      const r = canvas.getBoundingClientRect();
      canvasRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
    };
    syncRect();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncRect) : null;
    ro?.observe(canvas);
    window.addEventListener('resize', syncRect, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncRect);
    };
  }, []);

  useEffect(() => {
    resetAndStart();
    let rafId = 0;
    let lastHudUpdate = 0;
    let prevRenderNow = performance.now();

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const rawDt = Math.max(0, Math.min(50, now - prevRenderNow));
      prevRenderNow = now;

      const activeMods = modsRef.current;
      const approachMs = Math.max(280, Math.min(1300, 5500 / Math.max(4, activeMods.sekaiNoteSpeed)));

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx =
        canvas.getContext('2d', { alpha: false, desynchronized: true }) ||
        canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const rawDpr = window.devicePixelRatio || 1;
      const dpr = rawDpr >= 2 ? 2 : Math.min(rawDpr, 2);
      let rect = canvasRectRef.current;
      if (rect.width <= 0 || rect.height <= 0) {
        const liveRect = canvas.getBoundingClientRect();
        rect = {
          left: liveRect.left,
          top: liveRect.top,
          width: liveRect.width,
          height: liveRect.height,
        };
        canvasRectRef.current = rect;
      }
      const targetW = Math.floor(rect.width * dpr);
      const targetH = Math.floor(rect.height * dpr);
      if (targetW <= 0 || targetH <= 0) return;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        pGradCacheRef.current = null;
      }

      const w = canvas.width;
      const h = canvas.height;

      const audioCtx = rhythmAudio.ensureContext();
      if (!pausedRef.current && !audioScheduledRef.current && audioCtx.state === 'running') {
        schedulePlaybackFrom(pauseRawMsRef.current);
      }

      // VSync-locked PLL smoothed clock eliminates WebAudio quantum stepping/ghosting at 120/144/240Hz
      let liveRawMs: number;
      if (pausedRef.current || !audioScheduledRef.current || audioCtx.state !== 'running') {
        liveRawMs = pauseRawMsRef.current;
        smoothRawMsRef.current = liveRawMs;
        smoothActiveRef.current = false;
      } else {
        const hwRawMs = getHardwareRawMs(audioCtx);
        if (!smoothActiveRef.current) {
          smoothRawMsRef.current = hwRawMs;
          smoothActiveRef.current = true;
        } else {
          const predicted = smoothRawMsRef.current + rawDt * activeMods.speedMultiplier;
          const drift = hwRawMs - predicted;
          smoothRawMsRef.current =
            Math.abs(drift) > 40 ? hwRawMs : predicted + drift * 0.14;
        }
        smoothLastNowRef.current = now;
        liveRawMs = smoothRawMsRef.current;
      }
      const songMs = liveRawMs - activeMods.audioOffsetMs;

      const totalDur = Math.max(chart.durationMs, audioBuffer.duration * 1000);
      if (songMs > totalDur && !finishedRef.current) {
        finishGame(true);
        return;
      }
      if (!mods.noFail && !mods.autoPlay && statsRef.current.hp <= 0 && !finishedRef.current) {
        finishGame(false);
        return;
      }

      // Raised highway geometry matching Project SEKAI perspective across all devices
      const geom = getSekaiStageGeom(w, h, dpr);
      const { cx, topY, judgeY, bottomHalfW, topHalfW, isLandscape, isCompactLandscape } = geom;
      stageGeomRef.current = { cx, topY, judgeY, bottomHalfW, topHalfW };

      // Advance scan cursor O(visible)
      while (
        scanCursorRef.current < orderedNotes.length &&
        (judgedNotesRef.current.has(orderedNotes[scanCursorRef.current].id) ||
          orderedNotes[scanCursorRef.current].timeMs < songMs - 220)
      ) {
        scanCursorRef.current++;
      }

      // Autoplay, Hold & Frame-Swipe Carry-Over evaluation
      if (!pausedRef.current) {
        if (!mods.autoPlay) {
          const perfNow = performance.now();
          for (const p of pointersRef.current.values()) {
            if (
              songMs - p.recentSwipeTimeMs <= 115 &&
              songMs - p.lastFlickHitMs >= 16
            ) {
              const pLaneMin = Math.min(p.prevLane, p.lane);
              const pLaneMax = Math.max(p.prevLane, p.lane);
              const isHeldPtr = perfNow - p.downTimeMs >= 85;
              const { hitFlick } = checkTouchHits(pLaneMin, pLaneMax, true, songMs, isHeldPtr);
              if (hitFlick) {
                p.lastFlickHitMs = songMs;
                p.recentSwipeTimeMs = -99999;
              }
            }
          }
          if (pendingFlickSwipesRef.current.length > 0) {
            const nextPending: typeof pendingFlickSwipesRef.current = [];
            for (const sw of pendingFlickSwipesRef.current) {
              if (songMs > sw.expiresSongMs) continue;
              const { hitFlick } = checkTouchHits(
                sw.laneMin,
                sw.laneMax,
                true,
                songMs,
                sw.isHeld
              );
              if (!hitFlick) {
                nextPending.push(sw);
              }
            }
            pendingFlickSwipesRef.current = nextPending;
          }
        }

        for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
          const note = orderedNotes[i];
          if (note.timeMs > songMs + 160) break;
          if (judgedNotesRef.current.has(note.id)) continue;

          if (mods.autoPlay) {
            if (songMs >= note.timeMs) {
              if (note.kind !== 'damage') {
                applyJudgement(note, 'PERFECT', songMs, 0);
              } else {
                judgedNotesRef.current.add(note.id);
              }
            }
            continue;
          }

          const nLane = getNoteLane(note);
          const halfW = note.size + 1.85;

          if (note.kind === 'damage') {
            if (Math.abs(songMs - note.timeMs) <= 32) {
              for (const p of pointersRef.current.values()) {
                if (Math.abs(p.lane - nLane) <= note.size + 0.6) {
                  applyJudgement(note, 'MISS', songMs, 0);
                  break;
                }
              }
            } else if (songMs > note.timeMs + 45) {
              judgedNotesRef.current.add(note.id);
            }
            continue;
          }

          const isTickOrTrace = note.kind.includes('tick') || note.kind.includes('trace');
          const isSlideEnd =
            note.kind === 'slide_end' || note.kind === 'critical_slide_end';
          const isFlickNote = note.kind.includes('flick');

          if (isTickOrTrace && songMs >= note.timeMs - 85 && songMs <= note.timeMs + 165) {
            let touched = false;
            for (const p of pointersRef.current.values()) {
              const pMin = Math.min(p.prevLane, p.lane);
              const pMax = Math.max(p.prevLane, p.lane);
              if (
                (pMax >= nLane - halfW && pMin <= nLane + halfW) ||
                (p.heldLaneMax >= nLane - (note.size + 1.7) &&
                  p.heldLaneMin <= nLane + (note.size + 1.7))
              ) {
                touched = true;
                break;
              }
            }
            // If finger is holding an active slide ribbon overlapping this tick/trace, count as clean hold
            if (!touched && pointersRef.current.size > 0) {
              for (const conn of chart.connectors) {
                if (conn.isGuide) continue;
                if (songMs < conn.headTimeMs - 30 || songMs > conn.tailTimeMs + 30) continue;
                const span = Math.max(1, conn.tailTimeMs - conn.headTimeMs);
                const frac = Math.max(0, Math.min(1, (songMs - conn.headTimeMs) / span));
                const eased = applyConnectorEase(frac, conn.ease);
                const rawLane = conn.headLane + (conn.tailLane - conn.headLane) * eased;
                const cLane = mods.mirror ? -rawLane : rawLane;
                const cSize = conn.headSize + (conn.tailSize - conn.headSize) * eased;
                if (Math.abs(nLane - cLane) <= note.size + cSize + 1.25) {
                  for (const p of pointersRef.current.values()) {
                    const pMin = Math.min(p.prevLane, p.lane);
                    const pMax = Math.max(p.prevLane, p.lane);
                    if (
                      (pMax >= cLane - (cSize + 1.65) && pMin <= cLane + (cSize + 1.65)) ||
                      (p.heldLaneMax >= cLane - (cSize + 1.65) && p.heldLaneMin <= cLane + (cSize + 1.65))
                    ) {
                      touched = true;
                      break;
                    }
                  }
                }
                if (touched) break;
              }
            }
            if (!touched) {
              for (const snap of frameTouchSnapshotsRef.current) {
                if (
                  Math.abs(snap.timeMs - note.timeMs) <= 110 &&
                  snap.laneMax >= nLane - halfW &&
                  snap.laneMin <= nLane + halfW
                ) {
                  touched = true;
                  break;
                }
              }
            }
            if (touched) {
              applyJudgement(note, 'PERFECT', songMs, 0);
              continue;
            }
          }

          // For non-flick slide_end: release in [-220..+12ms] is rewarded via checkReleaseHits;
          // holding smoothly past +12ms all the way through +195ms also completes cleanly.
          if (isSlideEnd && songMs >= note.timeMs + 12 && songMs <= note.timeMs + 195) {
            let touched = false;
            const endHalfW = note.size + 2.1;
            for (const p of pointersRef.current.values()) {
              const pMin = Math.min(p.prevLane, p.lane);
              const pMax = Math.max(p.prevLane, p.lane);
              if (
                (pMax >= nLane - endHalfW && pMin <= nLane + endHalfW) ||
                (p.heldLaneMax >= nLane - endHalfW && p.heldLaneMin <= nLane + endHalfW)
              ) {
                touched = true;
                break;
              }
            }
            if (!touched) {
              for (const snap of frameTouchSnapshotsRef.current) {
                if (
                  Math.abs(snap.timeMs - note.timeMs) <= 110 &&
                  snap.laneMax >= nLane - endHalfW &&
                  snap.laneMin <= nLane + endHalfW
                ) {
                  touched = true;
                  break;
                }
              }
            }
            if (touched) {
              applyJudgement(note, 'PERFECT', songMs, 0);
              continue;
            }
          }

          const missAfter = isSlideEnd ? 205 : isFlickNote ? 210 : 170;
          if (songMs > note.timeMs + missAfter) {
            applyJudgement(note, 'MISS', songMs, 0);
          }
        }
        if (frameTouchSnapshotsRef.current.length > 0) {
          frameTouchSnapshotsRef.current = frameTouchSnapshotsRef.current.filter(
            (s) => songMs - s.timeMs <= 125
          );
        }
      }

      // True 3D projective perspective helper (steep top taper matching Project SEKAI reference)
      const PERSP_K = 3.7;
      const projAtDepth = (laneVal: number, depth: number) => {
        const y = topY + (judgeY - topY) * depth;
        const halfW = topHalfW + (bottomHalfW - topHalfW) * depth;
        const x = cx + (laneVal / 6) * halfW;
        return { x, y, halfW, depth };
      };
      const proj = (laneVal: number, progress: number) => {
        const p = Math.max(-0.2, Math.min(1.12, progress));
        const depth =
          p >= 0
            ? p / (1 + PERSP_K * (1 - p))
            : p / (1 + PERSP_K);
        return projAtDepth(laneVal, depth);
      };

      const botDepth = Math.max(1.15, (h - topY) / Math.max(1, judgeY - topY));

      // === 1 & 2. CACHED STATIC STAGE BACKDROP, SPOTLIGHTS & 3D HIGHWAY ===
      const activeBgImg =
        skin.bgMode === 'custom' && customSkinImgsRef.current.background
          ? customSkinImgsRef.current.background
          : bgImgRef.current;

      const activeSkinUi = getSkinUiTheme(skin);
      const bgId = activeBgImg ? `${activeBgImg.src}:${activeBgImg.naturalWidth}` : 'none';
      const stageCacheKey = `${w}x${h}|${dpr}|${bgId}|${activeMods.bgDim}|${skin.themeStyle}|${skin.sekai.tapFill}|${skin.sekai.flickFill}|${skin.sekai.judgeLine}|${activeSkinUi.bgBase}`;
      if (!stageCacheCanvasRef.current) {
        stageCacheCanvasRef.current = document.createElement('canvas');
      }
      const stageCache = stageCacheCanvasRef.current;
      if (stageCacheKeyRef.current !== stageCacheKey || stageCache.width !== w || stageCache.height !== h) {
        stageCache.width = w;
        stageCache.height = h;
        stageCacheKeyRef.current = stageCacheKey;
        const sctx = stageCache.getContext('2d', { alpha: false });
        if (sctx) {
          sctx.fillStyle = activeSkinUi.bgBase;
          sctx.fillRect(0, 0, w, h);
          const bgWash = sctx.createRadialGradient(w * 0.5, h * 0.3, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.85);
          bgWash.addColorStop(0, colorWithAlpha(skin.sekai.tapFill, 0.14));
          bgWash.addColorStop(0.55, colorWithAlpha(skin.sekai.flickFill, 0.08));
          bgWash.addColorStop(1, 'rgba(0,0,0,0)');
          sctx.fillStyle = bgWash;
          sctx.fillRect(0, 0, w, h);

          if (activeBgImg && activeBgImg.width > 0 && activeBgImg.height > 0) {
            const img = activeBgImg;
            const imgRatio = img.width / img.height;
            const canRatio = w / h;
            const dw = imgRatio > canRatio ? h * imgRatio : w;
            const dh = imgRatio > canRatio ? h : w / imgRatio;
            sctx.save();
            sctx.globalAlpha = Math.max(0.24, 1 - activeMods.bgDim * 0.72);
            sctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
            sctx.restore();
          }

          // Static stage spotlight beams
          sctx.save();
          sctx.globalAlpha = 0.32;
          const leftSpot = sctx.createLinearGradient(0, 0, cx, h * 0.9);
          leftSpot.addColorStop(
            0,
            skin.themeStyle === 'christmas'
              ? 'rgba(220, 38, 38, 0.34)'
              : skin.themeStyle === 'sakura'
                ? 'rgba(251, 113, 133, 0.34)'
                : skin.themeStyle === 'ocean' || skin.themeStyle === 'matcha'
                  ? 'rgba(20, 184, 166, 0.34)'
                  : skin.themeStyle === 'sunset' || skin.themeStyle === 'crimson'
                    ? 'rgba(249, 115, 22, 0.34)'
                    : 'rgba(139, 92, 246, 0.34)'
          );
          leftSpot.addColorStop(0.65, colorWithAlpha(skin.sekai.tapFill, 0.1));
          leftSpot.addColorStop(1, 'rgba(0, 0, 0, 0)');
          sctx.fillStyle = leftSpot;
          sctx.beginPath();
          sctx.moveTo(w * 0.05, 0);
          sctx.lineTo(w * 0.32, 0);
          sctx.lineTo(cx + bottomHalfW * 0.45, h);
          sctx.lineTo(cx - bottomHalfW * 0.9, h);
          sctx.closePath();
          sctx.fill();

          const rightSpot = sctx.createLinearGradient(w, 0, cx, h * 0.9);
          rightSpot.addColorStop(
            0,
            skin.themeStyle === 'christmas' || skin.themeStyle === 'citrus'
              ? 'rgba(22, 163, 74, 0.32)'
              : skin.themeStyle === 'ocean' || skin.themeStyle === 'galaxy'
                ? 'rgba(56, 189, 248, 0.30)'
                : 'rgba(236, 72, 153, 0.28)'
          );
          rightSpot.addColorStop(0.65, colorWithAlpha(skin.sekai.flickFill, 0.1));
          rightSpot.addColorStop(1, 'rgba(0, 0, 0, 0)');
          sctx.fillStyle = rightSpot;
          sctx.beginPath();
          sctx.moveTo(w * 0.95, 0);
          sctx.lineTo(w * 0.68, 0);
          sctx.lineTo(cx - bottomHalfW * 0.45, h);
          sctx.lineTo(cx + bottomHalfW * 0.9, h);
          sctx.closePath();
          sctx.fill();
          sctx.restore();

          // Semi-translucent 3D highway
          const topL = projAtDepth(-6, 0);
          const topR = projAtDepth(6, 0);
          const botL = projAtDepth(-6, botDepth);
          const botR = projAtDepth(6, botDepth);

          sctx.beginPath();
          sctx.moveTo(topL.x, topL.y);
          sctx.lineTo(topR.x, topR.y);
          sctx.lineTo(botR.x, botR.y);
          sctx.lineTo(botL.x, botL.y);
          sctx.closePath();
          const stageGrad = sctx.createLinearGradient(0, topY, 0, botL.y);
          stageGrad.addColorStop(0, 'rgba(14, 20, 38, 0.22)');
          stageGrad.addColorStop(0.55, 'rgba(14, 20, 38, 0.44)');
          stageGrad.addColorStop(0.8, 'rgba(10, 15, 30, 0.56)');
          stageGrad.addColorStop(1, 'rgba(10, 15, 30, 0.14)');
          sctx.fillStyle = stageGrad;
          sctx.fill();

          // 12-lane inner hairlines
          sctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
          sctx.lineWidth = Math.max(1, dpr * 0.75);
          sctx.beginPath();
          for (let l = -5; l <= 5; l += 2) {
            const tPt = projAtDepth(l, 0);
            const bPt = projAtDepth(l, botDepth);
            sctx.moveTo(tPt.x, tPt.y);
            sctx.lineTo(bPt.x, bPt.y);
          }
          sctx.stroke();

          // 5 Main vertical lane dividers
          sctx.strokeStyle = 'rgba(255, 255, 255, 0.21)';
          sctx.lineWidth = Math.max(1, dpr * 0.95);
          sctx.beginPath();
          for (let l = -4; l <= 4; l += 2) {
            const tPt = projAtDepth(l, 0);
            const bPt = projAtDepth(l, botDepth);
            sctx.moveTo(tPt.x, tPt.y);
            sctx.lineTo(bPt.x, bPt.y);
          }
          sctx.stroke();

          if (skin.themeStyle !== 'christmas') {
            sctx.strokeStyle = colorWithAlpha(skin.sekai.judgeLine, 0.36);
            sctx.lineWidth = Math.max(4, dpr * 3.2);
            for (const edge of [-6, 6]) {
              const tPt = projAtDepth(edge, 0);
              const bPt = projAtDepth(edge, botDepth);
              sctx.beginPath();
              sctx.moveTo(tPt.x, tPt.y);
              sctx.lineTo(bPt.x, bPt.y);
              sctx.stroke();
            }
            sctx.strokeStyle =
              skin.themeStyle === 'cyber'
                ? 'rgba(103, 232, 249, 0.92)'
                : skin.themeStyle === 'sakura'
                  ? 'rgba(253, 164, 175, 0.88)'
                  : 'rgba(224, 242, 254, 0.78)';
            sctx.lineWidth = Math.max(1.5, dpr * 1.1);
            for (const edge of [-6, 6]) {
              const tPt = projAtDepth(edge, 0);
              const bPt = projAtDepth(edge, botDepth);
              sctx.beginPath();
              sctx.moveTo(tPt.x, tPt.y);
              sctx.lineTo(bPt.x, bPt.y);
              sctx.stroke();
            }
          }
        }
      }

      // Single fast 1:1 hardware texture blit of static stage
      ctx.drawImage(stageCache, 0, 0);

      renderAmbientThemeAtmosphere(
        ctx,
        skin.themeStyle,
        ambientRef.current,
        w,
        h,
        dpr,
        pausedRef.current ? 0 : rawDt
      );

      if (skin.themeStyle === 'christmas') {
        // Candy-cane red & white alternating outer rails (animated)
        for (const edge of [-6, 6]) {
          const tPt = projAtDepth(edge, 0);
          const bPt = projAtDepth(edge, botDepth);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(4, dpr * 3.2);
          ctx.beginPath();
          ctx.moveTo(tPt.x, tPt.y);
          ctx.lineTo(bPt.x, bPt.y);
          ctx.stroke();

          ctx.save();
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = Math.max(3.2, dpr * 2.5);
          ctx.setLineDash([12 * dpr, 12 * dpr]);
          ctx.lineDashOffset = -(songMs * 0.03) * dpr;
          ctx.beginPath();
          ctx.moveTo(tPt.x, tPt.y);
          ctx.lineTo(bPt.x, bPt.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (skin.themeStyle === 'cyber' || skin.themeStyle === 'pixel') {
        // Subtle cyber/arcade horizontal scanlines scrolling down the highway
        const phaseOffset = ((Math.max(0, songMs) / 60000) * (chart.bpm || 120)) % 1;
        ctx.save();
        ctx.strokeStyle =
          skin.themeStyle === 'cyber' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(250, 204, 21, 0.12)';
        ctx.lineWidth = Math.max(1, dpr * 0.9);
        for (let step = 0; step < 5; step++) {
          const p = (step + phaseOffset) / 5;
          const pL = proj(-6, p);
          const pR = proj(6, p);
          ctx.beginPath();
          ctx.moveTo(pL.x, pL.y);
          ctx.lineTo(pR.x, pR.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // === 3. JUDGMENT RECEPTOR BAR: 6 GLASS SLOTS CONTAINING 12 SUB-ZONES ===
      const stageSpan = Math.max(120, judgeY - topY);
      const slotUnitW = bottomHalfW / 3;
      const sekaiBarThickness = Math.max(
        22 * dpr,
        Math.min(slotUnitW * 0.36, Math.max(24 * dpr, stageSpan * 0.072))
      );
      const halfDepthSpan = Math.min(0.065, (sekaiBarThickness / stageSpan) * 0.5);
      const slotTopD = 1 - halfDepthSpan;
      const slotBotD = 1 + halfDepthSpan;

      const litSubAlpha = new Float32Array(12);
      const litSubColor: string[] = new Array(12).fill('');
      for (const [subIdx, flash] of laneFlashesRef.current.entries()) {
        const age = (songMs - flash.timeMs) / 220;
        if (age > 1 || age < 0 || subIdx < 0 || subIdx > 11) {
          laneFlashesRef.current.delete(subIdx);
          continue;
        }
        litSubAlpha[subIdx] = 1 - age;
        litSubColor[subIdx] = flash.color;
      }
      for (const p of pointersRef.current.values()) {
        const subIdx = Math.max(0, Math.min(11, Math.floor(p.lane + 6)));
        litSubAlpha[subIdx] = 1;
        litSubColor[subIdx] = skin.sekai.tapFill;
      }
      // Highlight receptor sub-zones smoothly under actively held slides
      for (const conn of chart.connectors) {
        if (conn.isGuide || songMs < conn.headTimeMs || songMs > conn.tailTimeMs) continue;
        const headLane = mods.mirror ? -conn.headLane : conn.headLane;
        const tailLane = mods.mirror ? -conn.tailLane : conn.tailLane;
        const frac = (songMs - conn.headTimeMs) / Math.max(1, conn.tailTimeMs - conn.headTimeMs);
        const eased = applyConnectorEase(frac, conn.ease);
        const activeLane = headLane + (tailLane - headLane) * eased;
        const activeSize = conn.headSize + (conn.tailSize - conn.headSize) * eased;
        let held = mods.autoPlay;
        if (!held) {
          for (const p of pointersRef.current.values()) {
            if (Math.abs(p.lane - activeLane) <= activeSize + 1.35) {
              held = true;
              break;
            }
          }
        }
        if (held) {
          const slideColor = conn.critical ? skin.sekai.critFill : skin.sekai.slideFill;
          for (let sub = 0; sub < 12; sub++) {
            const sL = -6 + sub;
            const sR = sL + 1;
            if (sR > activeLane - activeSize + 0.1 && sL < activeLane + activeSize - 0.1) {
              litSubAlpha[sub] = 1;
              litSubColor[sub] = slideColor;
            }
          }
        }
      }

      // First pass: 12 Sub-Zone upward & downward continuous translucent perspective light cones
      for (let sub = 0; sub < 12; sub++) {
        const alpha = litSubAlpha[sub];
        if (alpha <= 0) continue;
        const l0 = -6 + sub;
        const l1 = l0 + 1;
        const far0 = projAtDepth(l0, 0.14);
        const far1 = projAtDepth(l1, 0.14);
        const near0 = projAtDepth(l0, slotTopD);
        const near1 = projAtDepth(l1, slotTopD);
        const subColor = litSubColor[sub] || skin.sekai.tapFill;

        const beam = ctx.createLinearGradient(0, far0.y, 0, near0.y);
        beam.addColorStop(0, 'rgba(139, 92, 246, 0)');
        beam.addColorStop(0.55, 'rgba(167, 139, 250, 0.34)');
        beam.addColorStop(0.88, subColor);
        beam.addColorStop(1, 'rgba(255, 255, 255, 0.85)');

        ctx.save();
        ctx.globalAlpha = alpha * 0.56;
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(far0.x, far0.y);
        ctx.lineTo(far1.x, far1.y);
        ctx.lineTo(near1.x, near1.y);
        ctx.lineTo(near0.x, near0.y);
        ctx.closePath();
        ctx.fill();

        // Continuous downward perspective light beam across the lower tap zone
        const bot0 = projAtDepth(l0, slotBotD);
        const bot1 = projAtDepth(l1, slotBotD);
        const end0 = projAtDepth(l0, botDepth);
        const end1 = projAtDepth(l1, botDepth);

        const lowerBeam = ctx.createLinearGradient(0, bot0.y, 0, end0.y);
        lowerBeam.addColorStop(0, colorWithAlpha(subColor, 0.88));
        lowerBeam.addColorStop(0.28, colorWithAlpha(subColor, 0.52));
        lowerBeam.addColorStop(0.7, colorWithAlpha(subColor, 0.22));
        lowerBeam.addColorStop(1, colorWithAlpha(subColor, 0.06));

        ctx.globalAlpha = alpha * 0.64;
        ctx.fillStyle = lowerBeam;
        ctx.beginPath();
        ctx.moveTo(bot0.x, bot0.y);
        ctx.lineTo(bot1.x, bot1.y);
        ctx.lineTo(end1.x, end1.y);
        ctx.lineTo(end0.x, end0.y);
        ctx.closePath();
        ctx.fill();

        const railGrad = ctx.createLinearGradient(0, bot0.y, 0, end0.y);
        railGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
        railGrad.addColorStop(0.45, colorWithAlpha(subColor, 0.46));
        railGrad.addColorStop(1, colorWithAlpha(subColor, 0.08));
        ctx.globalAlpha = alpha * 0.75;
        ctx.strokeStyle = railGrad;
        ctx.lineWidth = Math.max(1.2, dpr);
        ctx.beginPath();
        ctx.moveTo(bot0.x, bot0.y);
        ctx.lineTo(end0.x, end0.y);
        ctx.moveTo(bot1.x, bot1.y);
        ctx.lineTo(end1.x, end1.y);
        ctx.stroke();
        ctx.restore();
      }

      // Second pass: 6 Main glass slots, each housing 2 independent 1/12 sub-judgment zones
      for (let slot = 0; slot < 6; slot++) {
        const lStart = -6 + slot * 2;
        const lMid = lStart + 1;
        const lEnd = lStart + 2;

        const pT0 = projAtDepth(lStart, slotTopD);
        const pTM = projAtDepth(lMid, slotTopD);
        const pT1 = projAtDepth(lEnd, slotTopD);
        const pB0 = projAtDepth(lStart, slotBotD);
        const pBM = projAtDepth(lMid, slotBotD);
        const pB1 = projAtDepth(lEnd, slotBotD);

        const leftSub = slot * 2;
        const rightSub = slot * 2 + 1;
        const aL = litSubAlpha[leftSub];
        const aR = litSubAlpha[rightSub];
        const slotMaxAlpha = Math.max(aL, aR);

        // Base glass tint across the 6-slot container
        ctx.beginPath();
        ctx.moveTo(pT0.x, pT0.y);
        ctx.lineTo(pT1.x, pT1.y);
        ctx.lineTo(pB1.x, pB1.y);
        ctx.lineTo(pB0.x, pB0.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(18, 25, 45, 0.34)';
        ctx.fill();

        // Fill left sub-zone (1/12) if lit
        if (aL > 0) {
          ctx.save();
          ctx.globalAlpha = 0.28 + aL * 0.54;
          ctx.fillStyle = litSubColor[leftSub];
          ctx.beginPath();
          ctx.moveTo(pT0.x, pT0.y);
          ctx.lineTo(pTM.x, pTM.y);
          ctx.lineTo(pBM.x, pBM.y);
          ctx.lineTo(pB0.x, pB0.y);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Fill right sub-zone (1/12) if lit
        if (aR > 0) {
          ctx.save();
          ctx.globalAlpha = 0.28 + aR * 0.54;
          ctx.fillStyle = litSubColor[rightSub];
          ctx.beginPath();
          ctx.moveTo(pTM.x, pTM.y);
          ctx.lineTo(pT1.x, pT1.y);
          ctx.lineTo(pB1.x, pB1.y);
          ctx.lineTo(pBM.x, pBM.y);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Inner sub-divider tick separating the 2 sub-zones inside each glass slot (6x2 = 12)
        ctx.strokeStyle =
          slotMaxAlpha > 0 ? 'rgba(255, 255, 255, 0.45)' : 'rgba(190, 232, 255, 0.22)';
        ctx.lineWidth = Math.max(1, dpr * 0.85);
        ctx.beginPath();
        ctx.moveTo(pTM.x, pTM.y);
        ctx.lineTo(pBM.x, pBM.y);
        ctx.stroke();

        // Main 1/6 Glass Frame Border
        ctx.beginPath();
        ctx.moveTo(pT0.x, pT0.y);
        ctx.lineTo(pT1.x, pT1.y);
        ctx.lineTo(pB1.x, pB1.y);
        ctx.lineTo(pB0.x, pB0.y);
        ctx.closePath();
        if (slotMaxAlpha > 0) {
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.65)';
          ctx.lineWidth = Math.max(4.5, dpr * 3.8);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.8, dpr * 1.4);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(190, 232, 255, 0.48)';
          ctx.lineWidth = Math.max(1.2, dpr);
          ctx.stroke();
        }

        // Protruding center ornament centered over each main frame (distinct per skin!)
        if (skin.themeStyle !== 'minimal') {
          const slotCx = (pT0.x + pT1.x + pB0.x + pB1.x) / 4;
          const slotCy = (pT0.y + pB0.y) / 2;
          const slotH = pB0.y - pT0.y;
          const slotW = ((pT1.x - pT0.x) + (pB1.x - pB0.x)) / 2;
          const dHalfH = slotH * 0.72;
          const dHalfW = slotW * 0.34;

          if (skin.themeStyle === 'pixel') {
            const sq = Math.max(4, Math.min(dHalfW, dHalfH) * 0.85);
            ctx.strokeStyle = slotMaxAlpha > 0 ? '#FFFFFF' : 'rgba(250, 204, 21, 0.5)';
            ctx.lineWidth = Math.max(1.2, dpr);
            ctx.strokeRect(slotCx - sq, slotCy - sq * 0.75, sq * 2, sq * 1.5);
          } else if (skin.themeStyle === 'ocean' || skin.themeStyle === 'citrus') {
            const rad = Math.max(4, Math.min(dHalfW, dHalfH) * 0.72);
            ctx.strokeStyle =
              slotMaxAlpha > 0
                ? '#FFFFFF'
                : skin.themeStyle === 'citrus'
                  ? 'rgba(190, 242, 100, 0.48)'
                  : 'rgba(94, 234, 212, 0.45)';
            ctx.lineWidth = Math.max(1.2, dpr);
            ctx.beginPath();
            ctx.arc(slotCx, slotCy, rad, 0, Math.PI * 2);
            ctx.stroke();
          } else if (skin.themeStyle === 'sakura') {
            // 5-petal subtle blossom ring inside each slot
            ctx.strokeStyle = slotMaxAlpha > 0 ? '#FFF1F2' : 'rgba(251, 113, 133, 0.45)';
            ctx.lineWidth = Math.max(1.1, dpr * 0.9);
            const petR = Math.max(3, Math.min(dHalfW, dHalfH) * 0.42);
            for (let pIdx = 0; pIdx < 5; pIdx++) {
              const ang = (pIdx * Math.PI * 2) / 5 - Math.PI / 2;
              ctx.beginPath();
              ctx.arc(
                slotCx + Math.cos(ang) * petR * 0.75,
                slotCy + Math.sin(ang) * petR * 0.75,
                petR * 0.55,
                0,
                Math.PI * 2
              );
              ctx.stroke();
            }
          } else {
            ctx.strokeStyle =
              slotMaxAlpha > 0
                ? 'rgba(255, 255, 255, 0.92)'
                : skin.themeStyle === 'christmas'
                  ? 'rgba(253, 224, 71, 0.42)'
                  : skin.themeStyle === 'crimson'
                    ? 'rgba(239, 68, 68, 0.55)'
                    : 'rgba(255, 255, 255, 0.24)';
            ctx.lineWidth = Math.max(1.1, dpr * 0.9);
            ctx.beginPath();
            ctx.moveTo(slotCx, slotCy - dHalfH);
            ctx.lineTo(slotCx + dHalfW, slotCy);
            ctx.lineTo(slotCx, slotCy + dHalfH);
            ctx.lineTo(slotCx - dHalfW, slotCy);
            ctx.closePath();
            ctx.stroke();

            if (skin.themeStyle === 'christmas' || skin.themeStyle === 'galaxy') {
              ctx.fillStyle =
                slotMaxAlpha > 0
                  ? '#FEF08A'
                  : skin.themeStyle === 'galaxy'
                    ? 'rgba(165, 180, 252, 0.42)'
                    : 'rgba(253, 224, 71, 0.36)';
              ctx.beginPath();
              ctx.moveTo(slotCx, slotCy - dHalfH * 0.65);
              ctx.lineTo(slotCx + dHalfW * 0.22, slotCy - dHalfH * 0.16);
              ctx.lineTo(slotCx + dHalfW * 0.65, slotCy);
              ctx.lineTo(slotCx + dHalfW * 0.22, slotCy + dHalfH * 0.16);
              ctx.lineTo(slotCx, slotCy + dHalfH * 0.65);
              ctx.lineTo(slotCx - dHalfW * 0.22, slotCy + dHalfH * 0.16);
              ctx.lineTo(slotCx - dHalfW * 0.65, slotCy);
              ctx.lineTo(slotCx - dHalfW * 0.22, slotCy - dHalfH * 0.16);
              ctx.closePath();
              ctx.fill();
            } else if (
              skin.themeStyle === 'cyber' ||
              skin.themeStyle === 'gothic' ||
              skin.themeStyle === 'crimson'
            ) {
              ctx.beginPath();
              ctx.moveTo(slotCx, slotCy - dHalfH * 0.52);
              ctx.lineTo(slotCx + dHalfW * 0.52, slotCy);
              ctx.lineTo(slotCx, slotCy + dHalfH * 0.52);
              ctx.lineTo(slotCx - dHalfW * 0.52, slotCy);
              ctx.closePath();
              ctx.stroke();
            }
          }
        }
      }

      // Outer subtle glow rails around the entire receptor bar top & bottom
      const rT0 = projAtDepth(-6, slotTopD);
      const rT1 = projAtDepth(6, slotTopD);
      const rB0 = projAtDepth(-6, slotBotD);
      const rB1 = projAtDepth(6, slotBotD);
      ctx.strokeStyle = colorWithAlpha(skin.sekai.judgeLine, 0.65);
      ctx.lineWidth = Math.max(1.6, dpr * 1.2);
      ctx.beginPath();
      ctx.moveTo(rT0.x, rT0.y);
      ctx.lineTo(rT1.x, rT1.y);
      ctx.moveTo(rB0.x, rB0.y);
      ctx.lineTo(rB1.x, rB1.y);
      ctx.stroke();

      // === 4. SLIDE CONNECTORS (Smooth luminous milky ribbons with active hold feedback!) ===
      for (const conn of chart.connectors) {
        if (conn.tailTimeMs < songMs - 100 || conn.headTimeMs > songMs + approachMs) {
          continue;
        }
        const slices = 16;
        const headLane = mods.mirror ? -conn.headLane : conn.headLane;
        const tailLane = mods.mirror ? -conn.tailLane : conn.tailLane;

        const isActiveRange = songMs >= conn.headTimeMs && songMs <= conn.tailTimeMs;
        let activeLane = headLane;
        let activeSize = conn.headSize;
        let isHeld = mods.autoPlay;

        if (isActiveRange) {
          const fracNow =
            (songMs - conn.headTimeMs) / Math.max(1, conn.tailTimeMs - conn.headTimeMs);
          const easedNow = applyConnectorEase(fracNow, conn.ease);
          activeLane = headLane + (tailLane - headLane) * easedNow;
          activeSize = conn.headSize + (conn.tailSize - conn.headSize) * easedNow;
          if (!isHeld) {
            for (const p of pointersRef.current.values()) {
              if (Math.abs(p.lane - activeLane) <= activeSize + 1.35) {
                isHeld = true;
                break;
              }
            }
          }
        }

        const ptsLeft: { x: number; y: number }[] = [];
        const ptsRight: { x: number; y: number }[] = [];

        for (let s = 0; s <= slices; s++) {
          const frac = s / slices;
          const tMs = conn.headTimeMs + (conn.tailTimeMs - conn.headTimeMs) * frac;
          const prog = 1 - (tMs - songMs) / approachMs;
          const clampedProg = Math.max(0, Math.min(1.01, prog));

          const eased = applyConnectorEase(frac, conn.ease);
          const curLane = headLane + (tailLane - headLane) * eased;
          const curSize = conn.headSize + (conn.tailSize - conn.headSize) * eased;

          ptsLeft.push(proj(curLane - curSize, clampedProg));
          ptsRight.push(proj(curLane + curSize, clampedProg));
        }

        ctx.beginPath();
        ctx.moveTo(ptsLeft[0].x, ptsLeft[0].y);
        for (let s = 1; s < ptsLeft.length; s++) ctx.lineTo(ptsLeft[s].x, ptsLeft[s].y);
        for (let s = ptsRight.length - 1; s >= 0; s--) ctx.lineTo(ptsRight[s].x, ptsRight[s].y);
        ctx.closePath();

        // Luminous gradient ribbon fill (boosted when actively held, dimmed if unheld mid-slide)
        const ribTop = ptsLeft[ptsLeft.length - 1].y;
        const ribBot = ptsLeft[0].y;
        const ribGrad = ctx.createLinearGradient(0, ribTop, 0, ribBot);
        if (conn.isGuide) {
          ribGrad.addColorStop(0, conn.critical ? 'rgba(254, 240, 138, 0.14)' : 'rgba(167, 243, 208, 0.14)');
          ribGrad.addColorStop(1, conn.critical ? 'rgba(254, 249, 195, 0.34)' : 'rgba(220, 252, 231, 0.34)');
        } else if (isActiveRange && !isHeld && songMs > conn.headTimeMs + 55) {
          ribGrad.addColorStop(0, 'rgba(148, 163, 184, 0.16)');
          ribGrad.addColorStop(1, 'rgba(148, 163, 184, 0.36)');
        } else if (conn.critical) {
          ribGrad.addColorStop(0, isActiveRange && isHeld ? 'rgba(254, 240, 138, 0.48)' : 'rgba(254, 240, 138, 0.35)');
          ribGrad.addColorStop(1, isActiveRange && isHeld ? 'rgba(254, 249, 195, 0.86)' : 'rgba(254, 249, 195, 0.72)');
        } else {
          ribGrad.addColorStop(0, isActiveRange && isHeld ? 'rgba(167, 243, 208, 0.48)' : 'rgba(167, 243, 208, 0.35)');
          ribGrad.addColorStop(1, isActiveRange && isHeld ? 'rgba(220, 252, 231, 0.86)' : 'rgba(220, 252, 231, 0.72)');
        }
        ctx.fillStyle = ribGrad;
        ctx.fill();

        ctx.strokeStyle = conn.isGuide
          ? 'rgba(255, 255, 255, 0.25)'
          : isActiveRange && !isHeld && songMs > conn.headTimeMs + 55
            ? 'rgba(148, 163, 184, 0.42)'
            : conn.critical
              ? 'rgba(254, 240, 138, 0.86)'
              : 'rgba(255, 255, 255, 0.76)';
        ctx.lineWidth = Math.max(1.2, dpr * (isActiveRange && isHeld ? 1.55 : 1.1));
        ctx.stroke();

        // Active slide hold cursor (only bright & sparkling when held!)
        if (!conn.isGuide && isActiveRange) {
          const pL = proj(activeLane - activeSize, 1);
          const pR = proj(activeLane + activeSize, 1);
          const pC = proj(activeLane, 1);

          const noteW = Math.max(16, pR.x - pL.x);
          const noteH = sekaiBarThickness;
          ctx.save();
          if (!isHeld) ctx.globalAlpha = 0.42;
          const holdGrad = ctx.createLinearGradient(0, judgeY - noteH / 2, 0, judgeY + noteH / 2);
          holdGrad.addColorStop(0, '#FFFFFF');
          holdGrad.addColorStop(0.55, conn.critical ? '#FEF3C7' : '#D1FAE5');
          holdGrad.addColorStop(1, conn.critical ? '#FDE68A' : '#A7F3D0');
          ctx.fillStyle = holdGrad;
          roundRect(ctx, pL.x + 1, judgeY - noteH / 2, noteW - 2, noteH, noteH * 0.28);
          ctx.fill();
          ctx.strokeStyle = conn.critical ? skin.sekai.critFill : skin.sekai.slideFill;
          ctx.lineWidth = Math.max(2.6, noteH * 0.145);
          ctx.stroke();
          ctx.restore();

          if (isHeld && !pausedRef.current && Math.random() < 0.42 && particlesRef.current.length < 90) {
            particlesRef.current.push({
              x: pC.x + (Math.random() - 0.5) * noteW * 0.55,
              y: judgeY,
              vx: (Math.random() - 0.5) * 1.5,
              vy: -1.8 - Math.random() * 2.4,
              size: 3.4 + Math.random() * 2.6,
              color: conn.critical ? '#FEF08A' : '#6EE7B7',
              alpha: 0.92,
              life: 0,
              maxLife: 240,
              shape: 'diamond',
              rotation: 0,
              vRot: 0.04,
            });
          }
        }
      }

      // === 5. SIMULTANEOUS LINES ===
      for (const sim of chart.simLines) {
        const dt = sim.timeMs - songMs;
        if (dt > approachMs) break;
        if (dt < -60) continue;
        const prog = 1 - dt / approachMs;
        if (prog < 0 || prog > 1.03) continue;
        const lEdge = mods.mirror ? -sim.rightEdge : sim.leftEdge;
        const rEdge = mods.mirror ? -sim.leftEdge : sim.rightEdge;
        const p1 = proj(lEdge, prog);
        const p2 = proj(rEdge, prog);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(1.0, 2.2 * p1.depth);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      // === 6. NOTES (Authentic thick white-core beveled bars + recessed end ticks + 3D flick chevrons!) ===
      const visibleNotes: SekaiNote[] = [];
      for (let i = scanCursorRef.current; i < orderedNotes.length; i++) {
        const n = orderedNotes[i];
        if (judgedNotesRef.current.has(n.id)) continue;
        const dt = n.timeMs - songMs;
        if (dt > approachMs) break;
        if (dt < -145) continue;
        visibleNotes.push(n);
      }

      const maxNoteH = sekaiBarThickness;

      for (let i = visibleNotes.length - 1; i >= 0; i--) {
        const n = visibleNotes[i];
        const prog = 1 - (n.timeMs - songMs) / approachMs;
        if (prog < 0) continue;

        const lane = getNoteLane(n);
        const pL = proj(lane - n.size, prog);
        const pR = proj(lane + n.size, prog);
        const pC = proj(lane, prog);
        const noteW = Math.max(8 * dpr, pR.x - pL.x);
        const noteH = Math.max(2.5 * dpr, maxNoteH * (0.085 + 0.915 * pC.depth));

        // Slide Diamond Tick
        if (n.kind.includes('tick')) {
          const r = Math.max(4.5, noteH * 0.4);
          ctx.fillStyle = n.critical ? '#FDE047' : '#6EE7B7';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.5, dpr * 1.2);
          ctx.beginPath();
          ctx.moveTo(pC.x, pC.y - r);
          ctx.lineTo(pC.x + r * 1.1, pC.y);
          ctx.lineTo(pC.x, pC.y + r);
          ctx.lineTo(pC.x - r * 1.1, pC.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          continue;
        }

        const isFlick = n.kind.includes('flick');
        const isSlide = n.kind.includes('slide');
        const isTrace = n.kind.includes('trace');

        // Core fill (luminous pastel-white like screenshot) & vivid colored glow border
        let coreFill = '#E8FCFF';
        let rimColor = skin.sekai.tapFill;
        if (n.critical) {
          coreFill = '#FEF7D6';
          rimColor = skin.sekai.critFill;
        } else if (isFlick) {
          coreFill = '#FFE8F1';
          rimColor = skin.sekai.flickFill;
        } else if (isSlide) {
          coreFill = '#E6FFF3';
          rimColor = skin.sekai.slideFill;
        } else if (n.kind === 'damage') {
          coreFill = '#2E1065';
          rimColor = '#A78BFA';
        }

        const imgs = customSkinImgsRef.current;
        const customNoteImg =
          !isTrace && n.kind !== 'damage'
            ? isFlick
              ? imgs.flick || (n.critical ? imgs.critical : imgs.tap)
              : n.critical
                ? imgs.critical || imgs.tap
                : isSlide
                  ? imgs.slide || imgs.tap
                  : imgs.tap
            : null;
        const usedDedicatedFlickArt = Boolean(isFlick && imgs.flick);

        if (isTrace) {
          ctx.strokeStyle = rimColor;
          ctx.lineWidth = Math.max(2.4, noteH * 0.22);
          roundRect(
            ctx,
            pL.x + 2,
            pC.y - noteH * 0.36,
            noteW - 4,
            noteH * 0.72,
            Math.min(noteH * 0.2, 6 * dpr)
          );
          ctx.stroke();
        } else if (customNoteImg) {
          const rx = pL.x + 1;
          const rw = noteW - 2;
          if (usedDedicatedFlickArt) {
            const drawH = noteH * 1.95;
            ctx.drawImage(customNoteImg, rx, pC.y - drawH * 0.68, rw, drawH);
          } else {
            const drawH = noteH * 1.15;
            ctx.drawImage(customNoteImg, rx, pC.y - drawH / 2, rw, drawH);
          }
        } else {
          const rx = pL.x + 1;
          const ry = pC.y - noteH / 2;
          const rw = noteW - 2;

          // Outer tight color rim (reduced hazy bloom to prevent high-speed ghosting)
          ctx.strokeStyle = rimColor;
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = Math.max(3.5, noteH * 0.22);
          traceSekaiNotePath(ctx, skin.themeStyle, rx, ry, rw, noteH);
          ctx.stroke();

          // Zero-allocation luminous 3D beveled bright body
          ctx.globalAlpha = 1;
          ctx.fillStyle =
            skin.themeStyle === 'pixel' || skin.themeStyle === 'cyber' || n.kind === 'damage'
              ? rimColor
              : coreFill;
          traceSekaiNotePath(ctx, skin.themeStyle, rx, ry, rw, noteH);
          ctx.fill();

          if (skin.themeStyle === 'pixel' || skin.themeStyle === 'cyber') {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
            ctx.fillRect(rx + rw * 0.12, ry + noteH * 0.14, rw * 0.76, noteH * 0.26);
          } else if (rw > 14 && noteH >= 8) {
            // Glossy top specular lip & subtle tinted bottom bevel for thick Sekai slab depth
            const shinePad = Math.max(4, Math.min(10 * dpr, rw * 0.12));
            const bevelW = Math.max(2, rw - shinePad * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
            ctx.fillRect(
              rx + shinePad,
              ry + Math.max(1.5, noteH * 0.1),
              bevelW,
              Math.max(1.5, noteH * 0.18)
            );
            ctx.fillStyle = colorWithAlpha(rimColor, 0.22);
            ctx.fillRect(
              rx + shinePad,
              ry + noteH - Math.max(2.5, noteH * 0.26),
              bevelW,
              Math.max(1.5, noteH * 0.16)
            );
          }

          // Crisp colored border
          ctx.strokeStyle = skin.themeStyle === 'pixel' ? '#FFFFFF' : rimColor;
          ctx.lineWidth = Math.max(1.8, noteH * 0.145);
          traceSekaiNotePath(ctx, skin.themeStyle, rx, ry, rw, noteH);
          ctx.stroke();

          if (skin.themeStyle === 'christmas' && rw > 16) {
            // Gift-wrapped vertical & horizontal festive ribbon band
            const ribW = Math.max(4.5, Math.min(9 * dpr, rw * 0.18));
            ctx.fillStyle = n.critical ? '#DC2626' : '#FDE047';
            ctx.fillRect(pC.x - ribW / 2, ry + 1.5, ribW, noteH - 3);
            ctx.fillRect(rx + 2, pC.y - Math.max(1.5, noteH * 0.09), rw - 4, Math.max(3, noteH * 0.18));
          } else if (skin.themeStyle === 'ocean' && rw > 18) {
            // Glossy pearl bubble shine
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.beginPath();
            ctx.arc(rx + rw * 0.14, pC.y - noteH * 0.12, Math.max(2, noteH * 0.14), 0, Math.PI * 2);
            ctx.fill();
          } else if (rw > 18 && skin.themeStyle !== 'minimal') {
            // Authentic Sekai recessed vertical end-cap ticks near left & right edges
            const tickW = Math.max(2.4, Math.min(4.8 * dpr, rw * 0.068));
            const tickH = noteH * 0.48;
            const inset = Math.max(3.5, Math.min(7.5 * dpr, rw * 0.105));
            ctx.fillStyle = rimColor;
            roundRect(ctx, rx + inset, pC.y - tickH / 2, tickW, tickH, tickW * 0.35);
            ctx.fill();
            roundRect(ctx, rx + rw - inset - tickW, pC.y - tickH / 2, tickW, tickH, tickW * 0.35);
            ctx.fill();
          }

          if ((n.kind === 'slide_end' || n.kind === 'critical_slide_end') && rw > 16) {
            // Subtle upward release chevron/bar cue on slide tail
            const capW = Math.max(8, rw * 0.36);
            const capH = Math.max(2.2, noteH * 0.2);
            ctx.fillStyle = n.critical ? '#FEF08A' : '#A7F3D0';
            roundRect(ctx, pC.x - capW / 2, ry - capH * 0.45, capW, capH, capH * 0.45);
            ctx.fill();
          }
        }

        // Flick Chevron (chunkier 3D Project Sekai chevron, zero gradient allocation)
        if (isFlick && !usedDedicatedFlickArt) {
          const chevW = Math.max(13, Math.min(noteW * 0.46, noteH * 1.18));
          const chevH = chevW * 0.66;
          const thick = chevW * 0.38;
          const tilt = (mods.mirror ? -n.flickDirection : n.flickDirection) * 0.38;

          ctx.save();
          ctx.translate(pC.x, pC.y - noteH * 0.72);
          ctx.rotate(tilt);

          if (skin.themeStyle === 'pixel') {
            // Blocky 8-bit arrow
            const u = Math.max(2.2, chevW * 0.22);
            ctx.fillStyle = n.critical ? '#FDE047' : skin.sekai.flickFill;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = Math.max(1.4, dpr * 1.1);
            ctx.beginPath();
            ctx.rect(-u * 0.7, -u * 2.2, u * 1.4, u * 1.2);
            ctx.rect(-u * 1.8, -u * 1.1, u * 3.6, u * 1.0);
            ctx.rect(-u * 2.8, -u * 0.2, u * 1.4, u * 1.0);
            ctx.rect(u * 1.4, -u * 0.2, u * 1.4, u * 1.0);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(0, -chevH); // top apex
            ctx.lineTo(chevW, 0); // outer right wing
            ctx.lineTo(chevW - thick * 0.85, thick * 0.9); // lower right inner
            ctx.lineTo(0, -chevH + thick * 1.18); // inner apex
            ctx.lineTo(-chevW + thick * 0.85, thick * 0.9); // lower left inner
            ctx.lineTo(-chevW, 0); // outer left wing
            ctx.closePath();

            ctx.fillStyle = n.critical
              ? '#FACC15'
              : skin.themeStyle === 'christmas'
                ? '#7DD3FC'
                : skin.sekai.flickFill;
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = Math.max(1.8, dpr * 1.45);
            ctx.stroke();

            if (skin.themeStyle === 'cyber') {
              ctx.translate(0, -chevH * 0.55);
              ctx.scale(0.65, 0.65);
              ctx.strokeStyle = '#67E8F9';
              ctx.stroke();
            }
          }
          ctx.restore();
        }
      }

      // === 7. BURSTS & PARTICLES ===
      renderBurstsAndParticles(
        ctx,
        mods.hitEffectId,
        burstsRef.current,
        particlesRef.current,
        songMs,
        pausedRef.current ? 0 : rawDt
      );

      // === 8. RIGHT-SIDE COMBO COUNTER (Zero Overlap + AP=PERFECT & FC=GREAT Colors) ===
      if (statsRef.current.combo > 0) {
        const comboAge = Math.max(0, (songMs - statsRef.current.lastComboTime) / 1000);
        const comboScale = 1 + 0.16 * Math.exp(-comboAge * 16);
        const isAllPerfect =
          statsRef.current.great +
            statsRef.current.good +
            statsRef.current.bad +
            statsRef.current.miss ===
          0;
        const isFullCombo =
          !isAllPerfect &&
          statsRef.current.good + statsRef.current.bad + statsRef.current.miss === 0;

        const label = isAllPerfect ? 'ALL PERFECT' : isFullCombo ? 'FULL COMBO' : 'COMBO';
        const labelFontSize = Math.round((isCompactLandscape ? 11 : 12.5) * dpr);
        const numFontSize = Math.round(
          Math.min((isCompactLandscape ? 42 : 54) * dpr, w * 0.092)
        );
        // Place label cleanly above digit cap height so they never overlap
        const labelOffset = Math.round(numFontSize * 0.90 + 8 * dpr);

        ctx.save();
        ctx.font = `800 ${labelFontSize}px "Outfit", sans-serif`;
        const halfLabelW = ctx.measureText(label).width / 2;
        const desiredComboX = isLandscape
          ? Math.min(w - (isCompactLandscape ? 54 : 74) * dpr, cx + bottomHalfW * 0.9)
          : w - 48 * dpr;
        const comboX = Math.min(w - Math.max(40 * dpr, halfLabelW * 1.15 + 10 * dpr), desiredComboX);
        const comboY = topY + (judgeY - topY) * 0.49;

        ctx.translate(comboX, comboY);
        ctx.scale(comboScale, comboScale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';

        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.lineWidth = Math.max(2.2, 2.5 * dpr);
        ctx.strokeText(label, 0, -labelOffset);

        if (isAllPerfect) {
          // Exact same iridescent cyan-white-pink gradient as PERFECT
          const apGrad = ctx.createLinearGradient(0, -labelOffset - labelFontSize, 0, -labelOffset + 3);
          apGrad.addColorStop(0, '#FFFFFF');
          apGrad.addColorStop(0.45, '#67E8F9');
          apGrad.addColorStop(1, '#F472B6');
          ctx.fillStyle = apGrad;
        } else if (isFullCombo) {
          // Exact same pink as GREAT (#F472B6)
          ctx.fillStyle = '#F472B6';
        } else {
          ctx.fillStyle = '#FFFFFF';
        }
        ctx.fillText(label, 0, -labelOffset);

        ctx.font = `800 ${numFontSize}px "Outfit", sans-serif`;
        ctx.lineWidth = Math.max(3, 3.6 * dpr);
        ctx.strokeStyle = isAllPerfect
          ? 'rgba(103, 232, 249, 0.72)'
          : isFullCombo
            ? 'rgba(244, 114, 182, 0.68)'
            : 'rgba(219, 39, 119, 0.52)';
        ctx.strokeText(String(statsRef.current.combo), 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(String(statsRef.current.combo), 0, 0);
        ctx.restore();
      }

      // === 9. CENTER-HIGHWAY JUDGMENT TEXT (Iridescent PERFECT!) ===
      if (statsRef.current.lastJudge && songMs - statsRef.current.lastJudgeTime < 420) {
        const age = (songMs - statsRef.current.lastJudgeTime) / 420;
        const popScale = 0.88 + 0.24 * Math.exp(-age * 11);
        const jy = judgeY - (isCompactLandscape ? 40 : 52) * dpr - age * 8 * dpr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(age, 2));
        ctx.translate(cx, jy);
        ctx.scale(popScale, popScale);
        ctx.textAlign = 'center';
        const jSize = Math.round(
          Math.min((isCompactLandscape ? 23 : 28) * dpr, w * 0.058)
        );
        ctx.font = `800 ${jSize}px "Outfit", sans-serif`;

        ctx.lineWidth = Math.max(3, 3.6 * dpr);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.strokeText(statsRef.current.lastJudge, 0, 0);

        if (statsRef.current.lastJudge === 'PERFECT') {
          if (!pGradCacheRef.current || pGradCacheRef.current.jSize !== jSize) {
            const pGrad = ctx.createLinearGradient(0, -jSize * 0.8, 0, 4);
            pGrad.addColorStop(0, '#FFFFFF');
            pGrad.addColorStop(0.45, '#67E8F9');
            pGrad.addColorStop(1, '#F472B6');
            pGradCacheRef.current = { jSize, grad: pGrad };
          }
          ctx.fillStyle = pGradCacheRef.current.grad;
        } else {
          ctx.fillStyle = statsRef.current.lastJudgeColor;
        }
        ctx.fillText(statsRef.current.lastJudge, 0, 0);

        if (statsRef.current.lastJudgeTiming) {
          ctx.fillStyle =
            statsRef.current.lastJudgeTiming === 'FAST' ? '#38BDF8' : '#FB7185';
          ctx.font = `700 ${Math.round(11 * dpr)}px "JetBrains Mono", monospace`;
          ctx.fillText(statsRef.current.lastJudgeTiming, 0, -22 * dpr);
        }
        ctx.restore();
      }

      // Combo Milestone / Cut-in Banner (like "技能發動" position in screenshot)
      if (statsRef.current.milestoneText && songMs - statsRef.current.milestoneTime < 1300) {
        const mAge = (songMs - statsRef.current.milestoneTime) / 1300;
        const alpha = mAge < 0.15 ? mAge / 0.15 : mAge > 0.75 ? (1 - mAge) / 0.25 : 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        const bw = Math.min(w * 0.56, 230 * dpr);
        const bh = 34 * dpr;
        const bx = cx - bw / 2;
        const by = Math.max(
          topY + 42 * dpr,
          judgeY - (isCompactLandscape ? 98 : 125) * dpr
        );
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        roundRect(ctx, bx, by, bw, bh, 8 * dpr);
        ctx.fill();
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.82)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = '#7DD3FC';
        ctx.font = `700 ${Math.round(11 * dpr)}px "Outfit", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('FEVER COMBO', cx, by + 13 * dpr);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(13 * dpr)}px "Outfit", sans-serif`;
        ctx.fillText(statsRef.current.milestoneText, cx, by + 27 * dpr);
        ctx.restore();
      }

      // === 10. DIRECT DOM HUD SYNC (Zero React Re-renders, 60fps crisp updates!) ===
      if (now - lastHudUpdate >= 16) {
        lastHudUpdate = now;
        const s = statsRef.current;
        if (scoreTextRef.current) {
          scoreTextRef.current.textContent = String(Math.round(s.score)).padStart(8, '0');
        }
        if (scoreDeltaRef.current) {
          const showDelta = songMs - s.lastDeltaTime < 450 && s.lastDelta > 0;
          scoreDeltaRef.current.textContent = showDelta ? `+${s.lastDelta}` : '';
        }
        const ratio = Math.min(1, s.score / maxPossibleScore);
        if (scoreBarRef.current) {
          scoreBarRef.current.style.width = `${(ratio * 100).toFixed(1)}%`;
        }
        if (rankBadgeRef.current) {
          const rank =
            ratio >= 0.86 ? 'S' : ratio >= 0.68 ? 'A' : ratio >= 0.48 ? 'B' : ratio >= 0.28 ? 'C' : 'D';
          rankBadgeRef.current.textContent = rank;
        }
        if (lifeTextRef.current) {
          lifeTextRef.current.textContent = String(Math.round(s.hp));
        }
        if (lifeBarRef.current) {
          lifeBarRef.current.style.width = `${Math.max(0, Math.min(100, (s.hp / 1000) * 100))}%`;
        }
        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${Math.max(0, Math.min(100, (songMs / totalDur) * 100))}%`;
        }
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      clearResumeCountdown();
      stopAudio();
    };
  }, [chart, audioBuffer, mods.speedMultiplier, mods.mirror, mods.autoPlay, mods.noFail, mods.skinId]);

  const clientToLane = (clientX: number, clientY?: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect =
      canvasRectRef.current.width > 0 ? canvasRectRef.current : canvas.getBoundingClientRect();
    const geom = getSekaiStageGeom(Math.max(1, rect.width), Math.max(1, rect.height), 1);
    let tapHalfW = Math.max(1, geom.bottomHalfW);
    if (clientY !== undefined) {
      const relY = clientY - rect.top;
      const depthAtTap = Math.max(
        0.82,
        Math.min(1.22, (relY - geom.topY) / Math.max(1, geom.judgeY - geom.topY))
      );
      tapHalfW = Math.max(1, geom.topHalfW + (geom.bottomHalfW - geom.topHalfW) * depthAtTap);
    }
    const relX = clientX - rect.left - geom.cx;
    return Math.max(-6, Math.min(6, (relX / tapHalfW) * 6));
  };

  const currentSongMs = () => getCurrentSongMs();

  const handleUnlockAudio = () => {
    const ctx = rhythmAudio.ensureContext();
    if (ctx.state === 'running') {
      if (!audioScheduledRef.current && !pausedRef.current && !finishedRef.current) {
        schedulePlaybackFrom(pauseRawMsRef.current);
      }
      setNeedsAudioUnlock(false);
    } else {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running' && !pausedRef.current && !finishedRef.current) {
            schedulePlaybackFrom(pauseRawMsRef.current);
            setNeedsAudioUnlock(false);
          }
        })
        .catch(() => {});
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (!audioScheduledRef.current && !pausedRef.current) {
      handleUnlockAudio();
    }
    const lane = clientToLane(e.clientX, e.clientY);
    const fingerMin = Math.max(-6, lane - 0.35);
    const fingerMax = Math.min(6, lane + 0.35);
    const now = performance.now();
    const songMs = currentSongMs();
    pointersRef.current.set(e.pointerId, {
      id: e.pointerId,
      lane,
      prevLane: lane,
      heldLaneMin: lane,
      heldLaneMax: lane,
      y: e.clientY,
      startY: e.clientY,
      startX: e.clientX,
      anchorX: e.clientX,
      anchorY: e.clientY,
      trailX: e.clientX,
      trailY: e.clientY,
      trailTime: now,
      lastX: e.clientX,
      lastY: e.clientY,
      lastMoveTime: now,
      downTimeMs: now,
      lastFlickHitMs: -99999,
      recentSwipeTimeMs: -99999,
      samples: [{ x: e.clientX, y: e.clientY, t: now }],
    });
    frameTouchSnapshotsRef.current.push({ laneMin: fingerMin, laneMax: fingerMax, timeMs: songMs });
    const res = checkTouchHits(fingerMin, fingerMax, false, songMs, false);
    if (!res.hit && !pausedRef.current && !modsRef.current.autoPlay) {
      rhythmAudio.playEmptyTap('sekai');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ptr = pointersRef.current.get(e.pointerId);
    if (!ptr) return;

    const now = performance.now();
    const dtMove = Math.max(1, now - ptr.lastMoveTime);
    if (dtMove > 75) {
      // Finger paused on a hold/slide; reset flick anchor & rolling samples so slow drift never accumulates
      ptr.anchorX = ptr.lastX;
      ptr.anchorY = ptr.lastY;
      ptr.trailX = ptr.lastX;
      ptr.trailY = ptr.lastY;
      ptr.trailTime = now;
      ptr.recentSwipeTimeMs = -99999;
      ptr.samples = [{ x: ptr.lastX, y: ptr.lastY, t: now }];
    }

    const prevLane = ptr.lane;
    const lane = clientToLane(e.clientX, e.clientY);
    ptr.prevLane = prevLane;
    ptr.lane = lane;
    // Track smooth recent lane envelope so slight release drift on slanted/curved slides stays covered
    ptr.heldLaneMin = Math.min(lane, ptr.heldLaneMin + (lane - ptr.heldLaneMin) * 0.25);
    ptr.heldLaneMax = Math.max(lane, ptr.heldLaneMax + (lane - ptr.heldLaneMax) * 0.25);

    ptr.samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (ptr.samples.length > 2 && now - ptr.samples[1].t > 85) {
      ptr.samples.shift();
    }
    if (ptr.samples.length > 8) {
      ptr.samples.splice(0, ptr.samples.length - 8);
    }

    const laneMin = Math.min(prevLane, lane);
    const laneMax = Math.max(prevLane, lane);
    const stepDx = e.clientX - ptr.lastX;
    const stepDy = e.clientY - ptr.lastY;
    const stepDist = Math.hypot(stepDx, stepDy);
    const speed = stepDist / dtMove;

    const refPt = ptr.samples[0] || { x: ptr.trailX, y: ptr.trailY, t: ptr.trailTime };
    const dxWin = e.clientX - refPt.x;
    const dyWin = e.clientY - refPt.y;
    const dtWin = Math.max(12, now - refPt.t);
    const distWin = Math.hypot(dxWin, dyWin);
    const velWin = distWin / dtWin;

    const dxAnchor = e.clientX - ptr.anchorX;
    const dyAnchor = e.clientY - ptr.anchorY;
    const distAnchor = Math.hypot(dxAnchor, dyAnchor);
    const songMs = currentSongMs();

    frameTouchSnapshotsRef.current.push({ laneMin, laneMax, timeMs: songMs });

    const heldMs = now - ptr.downTimeMs;
    const isHeldSlide = heldMs >= 130;
    const isSwipe = isHeldSlide
      ? dyWin <= -14 ||
        (Math.abs(dyWin) >= 9 && distWin >= 22 && velWin >= 0.36) ||
        (distWin >= 30 && velWin >= 0.50)
      : dyWin <= -9 ||
        (distWin >= 12 && velWin >= 0.20) ||
        (speed >= 0.36 && stepDist >= 5 && distWin >= 8);

    if (isSwipe) {
      ptr.recentSwipeTimeMs = songMs;
    }

    if (isSwipe && songMs - ptr.lastFlickHitMs >= 16) {
      const { hitFlick } = checkTouchHits(laneMin, laneMax, true, songMs, heldMs >= 85);
      if (hitFlick) {
        ptr.lastFlickHitMs = songMs;
        ptr.recentSwipeTimeMs = -99999;
        ptr.anchorX = e.clientX;
        ptr.anchorY = e.clientY;
        ptr.trailX = e.clientX;
        ptr.trailY = e.clientY;
        ptr.trailTime = now;
        ptr.samples = [{ x: e.clientX, y: e.clientY, t: now }];
      } else {
        if (distAnchor > 24) {
          ptr.anchorX = e.clientX - (dxAnchor / distAnchor) * 16;
          ptr.anchorY = e.clientY - (dyAnchor / distAnchor) * 16;
        }
      }
    }

    if (now - ptr.trailTime >= 65) {
      ptr.trailX = ptr.lastX;
      ptr.trailY = ptr.lastY;
      ptr.trailTime = now;
    }

    ptr.lastX = e.clientX;
    ptr.lastY = e.clientY;
    ptr.lastMoveTime = now;
    ptr.y = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ptr = pointersRef.current.get(e.pointerId);
    if (ptr) {
      const lane = clientToLane(e.clientX, e.clientY);
      const laneMin = Math.min(ptr.prevLane, ptr.lane, lane, ptr.heldLaneMin);
      const laneMax = Math.max(ptr.prevLane, ptr.lane, lane, ptr.heldLaneMax);
      const songMs = currentSongMs();
      const now = performance.now();
      const heldMs = now - ptr.downTimeMs;
      const dtMove = Math.max(1, now - ptr.lastMoveTime);
      const refPt = ptr.samples[0] || { x: ptr.trailX, y: ptr.trailY, t: ptr.trailTime };
      const dyWin = e.clientY - refPt.y;
      const distWin = Math.hypot(e.clientX - refPt.x, dyWin);
      const velWin = distWin / Math.max(12, now - refPt.t);
      const stepDist = Math.hypot(e.clientX - ptr.lastX, e.clientY - ptr.lastY);

      const didSwipeOnLift =
        songMs - ptr.lastFlickHitMs >= 16 &&
        (songMs - ptr.recentSwipeTimeMs <= 115 ||
          (heldMs < 130 && dyWin <= -9) ||
          dyWin <= -12 ||
          (distWin >= 12 && velWin >= 0.22) ||
          (stepDist >= 5 && dtMove <= 35));

      let hitAnyFlick = false;
      if (didSwipeOnLift) {
        const res = checkTouchHits(
          Math.min(ptr.prevLane, ptr.lane, lane),
          Math.max(ptr.prevLane, ptr.lane, lane),
          true,
          songMs,
          heldMs >= 85
        );
        hitAnyFlick = res.hitFlick;
        if (!hitAnyFlick) {
          pendingFlickSwipesRef.current.push({
            laneMin: Math.min(ptr.prevLane, ptr.lane, lane),
            laneMax: Math.max(ptr.prevLane, ptr.lane, lane),
            swipeSongMs: songMs,
            expiresSongMs: songMs + 135,
            isHeld: heldMs >= 85,
          });
        }
      }

      if (!hitAnyFlick) {
        tryLiftSlideEndFlick(laneMin, laneMax, songMs, ptr);
      }
      checkReleaseHits(laneMin, laneMax, songMs, ptr);
      pointersRef.current.delete(e.pointerId);
    }
  };

  // Prevent browser native touch gesture interference, iOS 3-finger Undo ("還原") HUD, zoom/scroll/callout
  // and ensure pointerup outside canvas cleanly releases held lanes & triggers off-edge flicks.
  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const preventTouch = (ev: TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('button, input, a, [data-allow-touch]')) return;
      if (ev.cancelable) ev.preventDefault();
    };
    const preventGesture = (ev: Event) => {
      if (ev.cancelable) ev.preventDefault();
    };
    if (root) {
      root.addEventListener('touchstart', preventTouch, { passive: false });
      root.addEventListener('touchmove', preventTouch, { passive: false });
      root.addEventListener('touchend', preventTouch, { passive: false });
      root.addEventListener('touchcancel', preventTouch, { passive: false });
      root.addEventListener('selectstart', preventGesture);
      root.addEventListener('contextmenu', preventGesture);
    }
    if (canvas) {
      canvas.addEventListener('touchstart', preventTouch, { passive: false });
      canvas.addEventListener('touchmove', preventTouch, { passive: false });
      canvas.addEventListener('touchend', preventTouch, { passive: false });
      canvas.addEventListener('touchcancel', preventTouch, { passive: false });
    }
    window.addEventListener('gesturestart', preventGesture, { passive: false });
    window.addEventListener('gesturechange', preventGesture, { passive: false });
    window.addEventListener('gestureend', preventGesture, { passive: false });
    const onWindowPointerEnd = (ev: PointerEvent) => {
      const ptr = pointersRef.current.get(ev.pointerId);
      if (!ptr || ptr.isKey) return;
      const lane = clientToLane(ev.clientX, ev.clientY);
      const laneMin = Math.min(ptr.prevLane, ptr.lane, lane, ptr.heldLaneMin);
      const laneMax = Math.max(ptr.prevLane, ptr.lane, lane, ptr.heldLaneMax);
      const songMs = currentSongMs();
      const now = performance.now();
      const heldMs = now - ptr.downTimeMs;
      const dtMove = Math.max(1, now - ptr.lastMoveTime);
      const refPt = ptr.samples[0] || { x: ptr.trailX, y: ptr.trailY, t: ptr.trailTime };
      const dyWin = ev.clientY - refPt.y;
      const distWin = Math.hypot(ev.clientX - refPt.x, dyWin);
      const velWin = distWin / Math.max(12, now - refPt.t);
      const stepDist = Math.hypot(ev.clientX - ptr.lastX, ev.clientY - ptr.lastY);

      const didSwipeOnLift =
        songMs - ptr.lastFlickHitMs >= 16 &&
        (songMs - ptr.recentSwipeTimeMs <= 115 ||
          (heldMs < 130 && dyWin <= -9) ||
          dyWin <= -12 ||
          (distWin >= 12 && velWin >= 0.22) ||
          (stepDist >= 5 && dtMove <= 35));

      let hitAnyFlick = false;
      if (didSwipeOnLift) {
        const res = checkTouchHits(
          Math.min(ptr.prevLane, ptr.lane, lane),
          Math.max(ptr.prevLane, ptr.lane, lane),
          true,
          songMs,
          heldMs >= 85
        );
        hitAnyFlick = res.hitFlick;
        if (!hitAnyFlick) {
          pendingFlickSwipesRef.current.push({
            laneMin: Math.min(ptr.prevLane, ptr.lane, lane),
            laneMax: Math.max(ptr.prevLane, ptr.lane, lane),
            swipeSongMs: songMs,
            expiresSongMs: songMs + 135,
            isHeld: heldMs >= 85,
          });
        }
      }

      if (!hitAnyFlick) {
        tryLiftSlideEndFlick(laneMin, laneMax, songMs, ptr);
      }
      checkReleaseHits(laneMin, laneMax, songMs, ptr);
      pointersRef.current.delete(ev.pointerId);
    };
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    return () => {
      if (root) {
        root.removeEventListener('touchstart', preventTouch);
        root.removeEventListener('touchmove', preventTouch);
        root.removeEventListener('touchend', preventTouch);
        root.removeEventListener('touchcancel', preventTouch);
        root.removeEventListener('selectstart', preventGesture);
        root.removeEventListener('contextmenu', preventGesture);
      }
      if (canvas) {
        canvas.removeEventListener('touchstart', preventTouch);
        canvas.removeEventListener('touchmove', preventTouch);
        canvas.removeEventListener('touchend', preventTouch);
        canvas.removeEventListener('touchcancel', preventTouch);
      }
      window.removeEventListener('gesturestart', preventGesture);
      window.removeEventListener('gesturechange', preventGesture);
      window.removeEventListener('gestureend', preventGesture);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
    };
  }, [orderedNotes, chart, mods.mirror, mods.autoPlay]);

  useEffect(() => {
    const keyConfigs: Record<string, { id: number; lane: number }> = {
      s: { id: -101, lane: -5 },
      d: { id: -102, lane: -3 },
      f: { id: -103, lane: -1 },
      g: { id: -104, lane: 0 },
      h: { id: -105, lane: 1 },
      j: { id: -106, lane: 3 },
      k: { id: -107, lane: 5 },
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        togglePause();
        return;
      }
      const cfg = keyConfigs[e.key.toLowerCase()];
      if (!cfg) return;
      if (!audioScheduledRef.current && !pausedRef.current) {
        handleUnlockAudio();
      }
      const now = performance.now();
      const ms = currentSongMs();
      pointersRef.current.set(cfg.id, {
        id: cfg.id,
        lane: cfg.lane,
        prevLane: cfg.lane,
        heldLaneMin: cfg.lane - 0.4,
        heldLaneMax: cfg.lane + 0.4,
        y: 0,
        startY: 0,
        startX: 0,
        anchorX: 0,
        anchorY: 0,
        trailX: 0,
        trailY: 0,
        trailTime: now,
        lastX: 0,
        lastY: 0,
        lastMoveTime: now,
        downTimeMs: now,
        lastFlickHitMs: -99999,
        recentSwipeTimeMs: -99999,
        samples: [],
        isKey: true,
      });
      frameTouchSnapshotsRef.current.push({
        laneMin: cfg.lane - 0.4,
        laneMax: cfg.lane + 0.4,
        timeMs: ms,
      });
      const tapRes = checkTouchHits(cfg.lane - 0.35, cfg.lane + 0.35, false, ms);
      let anyHit = tapRes.hit;
      if (!tapRes.hit) {
        const flickRes = checkTouchHits(cfg.lane - 0.35, cfg.lane + 0.35, true, ms);
        anyHit = flickRes.hit;
      }
      if (!anyHit && !pausedRef.current && !modsRef.current.autoPlay) {
        rhythmAudio.playEmptyTap('sekai');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const cfg = keyConfigs[e.key.toLowerCase()];
      if (!cfg) return;
      const ptr = pointersRef.current.get(cfg.id);
      const ms = currentSongMs();
      checkReleaseHits(cfg.lane - 0.5, cfg.lane + 0.5, ms, ptr);
      pointersRef.current.delete(cfg.id);
    };
    const onBlur = () => {
      for (const [id, ptr] of pointersRef.current.entries()) {
        if (ptr.isKey) pointersRef.current.delete(id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [mods, chart]);

  const uiSkin = getSkinConfig(mods.skinId);
  const uiTheme = getSkinUiTheme(uiSkin);

  return (
    <div
      ref={rootRef}
      className="fixed-app-screen z-50 flex flex-col select-none touch-canvas"
      style={{ backgroundColor: uiTheme.bgBase }}
    >
      {/* Song Progress Hairline */}
      <div className="absolute top-0 left-0 right-0 h-0.5 bg-white/10 z-30 pointer-events-none">
        <div
          ref={progressBarRef}
          className="h-full"
          style={{ width: '0%', backgroundColor: uiTheme.accentPrimary }}
        />
      </div>

      {/* Authentic Project Sekai Top HUD */}
      <div className="absolute top-0 left-0 right-0 z-20 hud-safe sm:pt-3 sm:px-4 flex items-start justify-between gap-2 pointer-events-none">
        {/* Top-Left: Double-Diamond Rank Badge + Angled SCORE Bar + Zero-Padded Score */}
        <div className="sekai-hud-left flex items-start">
          {/* Double-Layered 45° Diamond Rank Emblem */}
          <div className="relative w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center shrink-0 z-10 -mr-2.5">
            <div className="absolute w-10 h-10 sm:w-11 sm:h-11 rotate-45 rounded-[4px] bg-white/95 shadow-md" />
            <div className="absolute w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rotate-45 rounded-[3px] bg-[#363f5b] border border-cyan-300/80" />
            <span
              ref={rankBadgeRef}
              className="relative font-display text-xl sm:text-2xl font-extrabold text-cyan-200 drop-shadow-[0_1px_2px_rgba(15,23,42,0.95)]"
            >
              D
            </span>
          </div>

          <div className="w-[138px] min-[400px]:w-[172px] sm:w-[270px] pt-0.5">
            {/* Top Labels Row: SCORE + Aligned C B A S */}
            <div className="relative h-3.5 text-[10px] sm:text-[11px] font-extrabold tracking-wider text-white pl-3.5 drop-shadow-[0_1px_2px_rgba(15,23,42,0.95)]">
              <span className="inline-block">SCORE</span>
              <span className="absolute left-[28%] -translate-x-1/2">C</span>
              <span className="absolute left-[48%] -translate-x-1/2">B</span>
              <span className="absolute left-[68%] -translate-x-1/2">A</span>
              <span className="absolute left-[86%] -translate-x-1/2">S</span>
            </div>

            {/* Slanted White-Framed Track */}
            <div className="relative h-3.5 sm:h-4 -skew-x-[22deg] bg-[#23293e]/85 border-[1.5px] border-white/90 rounded-[2px] overflow-hidden shadow-md pl-2">
              <div
                ref={scoreBarRef}
                className="h-full bg-gradient-to-r from-amber-300 via-lime-400 to-teal-300"
                style={{ width: '0%' }}
              />
              {/* Aligned Rank Dividers */}
              <div className="absolute inset-y-0 left-[28%] w-[1.5px] bg-white/65" />
              <div className="absolute inset-y-0 left-[48%] w-[1.5px] bg-white/65" />
              <div className="absolute inset-y-0 left-[68%] w-[1.5px] bg-white/65" />
              <div className="absolute inset-y-0 left-[86%] w-[1.5px] bg-white/65" />
            </div>

            {/* 8-Digit Zero-Padded Score + Delta */}
            <div className="flex items-baseline gap-1.5 mt-0.5 pl-3">
              <span
                ref={scoreTextRef}
                className="font-mono-num text-lg min-[400px]:text-xl sm:text-[26px] leading-none font-black text-white tracking-tight drop-shadow-[0_2px_2px_rgba(15,23,42,0.98)]"
              >
                00000000
              </span>
              <span
                ref={scoreDeltaRef}
                className="font-mono-num text-xs sm:text-sm font-extrabold text-cyan-200 drop-shadow-[0_1px_2px_rgba(15,23,42,0.95)]"
              />
            </div>
          </div>
        </div>

        {/* Top-Right: Slanted LIFE Panel + Rounded Square Pause Button */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="sekai-hud-life relative w-[104px] min-[400px]:w-[132px] sm:w-[195px]">
            <div className="flex items-baseline justify-between px-2.5 pb-0.5 text-[11px] sm:text-xs font-extrabold drop-shadow-[0_1px_2px_rgba(15,23,42,0.95)]">
              <span className="text-white tracking-wider pl-2">LIFE</span>
              <span ref={lifeTextRef} className="font-mono-num text-emerald-300 text-xs sm:text-sm">
                1000
              </span>
            </div>

            <div className="relative flex items-center">
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#1e263b] border-[1.5px] border-white/90 flex items-center justify-center -mr-2.5 z-10 shadow-sm">
                <Heart className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 fill-current" />
              </div>
              <div className="flex-1 h-3 sm:h-3.5 skew-x-[22deg] bg-[#23293e]/85 border-[1.5px] border-white/90 rounded-[2px] overflow-hidden pl-2 shadow-md">
                <div
                  ref={lifeBarRef}
                  className="h-full bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300"
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={togglePause}
            className="pointer-events-auto min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/95 hover:bg-white text-slate-800 border border-slate-200 shadow-lg transition-colors"
            aria-label="暫停遊戲"
          >
            <Pause className="w-5 h-5 fill-current" />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-full block touch-canvas"
        style={{ transform: 'translateZ(0)', willChange: 'transform' }}
      />

      {needsAudioUnlock && !paused && resumeCountdown === null && (
        <div
          onPointerDown={handleUnlockAudio}
          className="absolute inset-0 z-30 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
        >
          <div
            style={{
              backgroundColor: uiTheme.surfaceElevated,
              borderColor: uiTheme.accentPrimary,
              borderRadius: uiTheme.radiusCard,
            }}
            className="border px-6 py-4 text-center space-y-1.5 shadow-2xl"
          >
            <div className="text-sm font-bold text-white">點擊螢幕啟動音訊同步</div>
            <div className="text-xs text-slate-400">確保音軌與譜面零誤差同時播放</div>
          </div>
        </div>
      )}

      {resumeCountdown !== null && (
        <div className="absolute inset-0 z-40 bg-black/45 flex flex-col items-center justify-center pointer-events-none select-none">
          <div
            style={{
              backgroundColor: uiTheme.surfaceElevated,
              borderColor: uiTheme.accentPrimary,
              boxShadow: `0 0 40px ${uiTheme.cdGlowColor}`,
            }}
            className="w-28 h-28 rounded-full border-2 flex items-center justify-center"
          >
            <span
              className="font-display text-6xl font-black tabular-nums"
              style={{ color: uiTheme.accentPrimary }}
            >
              {resumeCountdown}
            </span>
          </div>
          <span
            className="mt-3 text-xs font-semibold tracking-widest"
            style={{ color: uiTheme.accentPrimary }}
          >
            準備繼續遊玩
          </span>
        </div>
      )}

      {paused && (
        <div className="absolute inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div
            style={{
              backgroundColor: uiTheme.surfaceElevated,
              borderColor: uiTheme.borderColor,
              borderRadius: uiTheme.radiusCard,
            }}
            className="my-auto w-full max-w-xs max-h-[92dvh] overflow-y-auto border p-5 flex flex-col gap-2.5 text-center shrink-0"
          >
            <h3 className="font-display text-xl font-bold text-white">遊戲暫停</h3>
            <p className="text-xs text-slate-400 truncate">
              {title} · {difficulty}
            </p>
            {onUpdateAudioOffset && (
              <div className="mt-1 bg-white/[0.04] border border-white/10 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">音訊同步校正</span>
                  <span className="font-mono-num font-bold text-teal-300">
                    {mods.audioOffsetMs > 0 ? `+${mods.audioOffsetMs}` : mods.audioOffsetMs} ms
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {([-50, -10, 0, 10, 50] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() =>
                        onUpdateAudioOffset(
                          step === 0
                            ? 0
                            : Math.max(-300, Math.min(300, mods.audioOffsetMs + step))
                        )
                      }
                      className="h-8 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono-num font-semibold text-slate-200"
                    >
                      {step === 0 ? '歸零' : step > 0 ? `+${step}` : step}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={togglePause}
              className="mt-1 h-12 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4" />
              繼續遊玩
            </button>
            <button
              type="button"
              onClick={resetAndStart}
              className="h-12 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              重新開始
            </button>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                onExit();
              }}
              className="h-12 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              返回選曲
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function getSekaiStageGeom(w: number, h: number, dpr: number) {
  const cssH = h / Math.max(1, dpr);
  const aspect = w / Math.max(1, h);
  const isLandscape = aspect > 1.12;
  const isCompactLandscape = isLandscape && cssH < 560;
  const isNarrowPortrait = aspect < 0.78;

  const cx = w / 2;
  const topY = isNarrowPortrait ? h * 0.015 : -h * 0.012;
  const judgeY = isCompactLandscape
    ? h * 0.765
    : isNarrowPortrait
      ? h * 0.78
      : h * 0.79;
  const bottomHalfW = isCompactLandscape
    ? Math.min(w * 0.435, h * 0.75)
    : isLandscape
      ? Math.min(w * 0.435, h * 0.745)
      : Math.min(w * 0.465, h * 0.68);
  const topHalfW = bottomHalfW * 0.042;

  return { cx, topY, judgeY, bottomHalfW, topHalfW, isLandscape, isCompactLandscape };
}

function applyConnectorEase(t: number, ease: 'linear' | 'in' | 'out' | 'inOut'): number {
  if (ease === 'in') return t * t;
  if (ease === 'out') return 1 - (1 - t) * (1 - t);
  if (ease === 'inOut') return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return t;
}

function colorWithAlpha(hex: string, alpha: number): string {
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return clean;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
