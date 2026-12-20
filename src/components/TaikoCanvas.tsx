import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  LogOut,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react';
import type {
  GameMods,
  ParsedTaikoBeatmap,
  PlayResult,
  TaikoNote,
} from '../types/rhythm';
import { getTaikoHitWindows } from '../utils/taikoParser';
import { rhythmAudio } from '../utils/soundFx';
import { useFullscreen } from '../hooks/useFullscreen';
import { getSkinConfig, getSkinUiTheme, getTaikoSkinTheme, type NoteSkinConfig } from '../utils/skins';
import { resolveLoadedSkinImages } from '../utils/skinCanvasHelpers';
import { OffsetCalibratorModal } from './OffsetCalibratorModal';

interface TaikoCanvasProps {
  beatmap: ParsedTaikoBeatmap;
  audioBuffer: AudioBuffer;
  coverUrl: string;
  mods: GameMods;
  skinConfig?: NoteSkinConfig;
  onUpdateAudioOffset?: (nextOffsetMs: number) => void;
  onToggleHaptics?: (enabled: boolean) => void;
  onFinish: (result: PlayResult) => void;
  onExit: () => void;
}

type DrumSide = 'kat_l' | 'don_l' | 'don_r' | 'kat_r';

interface PointerTrack {
  side: DrumSide;
  x: number;
  y: number;
  lastRollMs: number;
  distAccum: number;
}

interface NoteRuntimeState {
  judged: boolean;
  hitTime?: number;
  rollHits: number;
  balloonPopped?: boolean;
  dualBonused?: boolean;
  hitIsDon?: boolean;
}

interface FlyingNoteFx {
  kind: 'don' | 'kat';
  big: boolean;
  great: boolean;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  createdAtMs: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  lifeMs: number;
  createdAtMs: number;
}

interface HitRingFx {
  x: number;
  y: number;
  color: string;
  big: boolean;
  createdAtMs: number;
}

interface JudgePopup {
  label: '良' | '可' | '不可';
  sub: string;
  color: string;
  createdAtMs: number;
}

interface BigNoteDualCandidate {
  noteId: number;
  isDon: boolean;
  hitSongMs: number;
  bonusClaimed: boolean;
}

const FLASH_DURATION_MS = 100; // <= 0.1s crisp instant highlight fade
const DUAL_TAP_WINDOW_MS = 30; // 30ms tolerance for big note dual-finger bonus
const ROLL_SLIDE_STEP_PX = 34; // drag distance to trigger friction roll hit
const ROLL_SLIDE_COOLDOWN_MS = 28; // min ms per finger between slide hits

function triggerHaptic(enabled: boolean | undefined, ms = 12) {
  if (enabled === false) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Graceful no-op on iOS Safari / restricted environments
  }
}

export const TaikoCanvas: React.FC<TaikoCanvasProps> = ({
  beatmap,
  audioBuffer,
  coverUrl,
  mods,
  skinConfig,
  onUpdateAudioOffset,
  onToggleHaptics,
  onFinish,
  onExit,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resolvedSkin = skinConfig || getSkinConfig(mods.skinId);
  const taikoTheme = getTaikoSkinTheme(resolvedSkin);
  const taikoThemeRef = useRef(taikoTheme);
  taikoThemeRef.current = taikoTheme;
  const resolvedSkinRef = useRef(resolvedSkin);
  resolvedSkinRef.current = resolvedSkin;
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const customImgsRef = useRef(resolveLoadedSkinImages(resolvedSkin.assets));
  useEffect(() => {
    customImgsRef.current = resolveLoadedSkinImages(resolvedSkin.assets, () => {
      if (!isMountedRef.current) return;
      customImgsRef.current = resolveLoadedSkinImages(resolvedSkin.assets);
      stageCacheRef.current = null;
    });
    stageCacheRef.current = null;
    drumCacheRef.current = null;
  }, [
    resolvedSkin.id,
    resolvedSkin.assets?.don,
    resolvedSkin.assets?.kat,
    resolvedSkin.assets?.taikoBg,
    resolvedSkin.assets?.background,
  ]);

  const [paused, setPaused] = useState(false);
  const [showCalibrator, setShowCalibrator] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [fsHint, setFsHint] = useState('');

  const fsTimerRef = useRef<number | null>(null);
  const { isFullscreen, toggleFullscreen } = useFullscreen((msg) => {
    setFsHint(msg);
    if (fsTimerRef.current) window.clearTimeout(fsTimerRef.current);
    fsTimerRef.current = window.setTimeout(() => setFsHint(''), 4200);
  });

  useEffect(() => {
    return () => {
      if (fsTimerRef.current) window.clearTimeout(fsTimerRef.current);
    };
  }, []);

  const pausedRef = useRef(false);
  const showCalibratorRef = useRef(false);
  showCalibratorRef.current = showCalibrator;
  const resumeCountdownRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const modsRef = useRef(mods);
  modsRef.current = mods;

  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const rollBannerRef = useRef<HTMLDivElement | null>(null);

  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rawAnchorCtxTimeRef = useRef<number>(0);
  const rawAnchorSongMsRef = useRef<number>(-1500);
  const pauseRawMsRef = useRef<number>(-1500);
  const audioScheduledRef = useRef<boolean>(false);
  const finishedRef = useRef<boolean>(false);

  const canvasRectRef = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const stageCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const drumCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const bgCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);

  const statsRef = useRef({
    score: 0,
    combo: 0,
    maxCombo: 0,
    soul: 0, // 0..100 (>= 75 is clear!)
    great: 0, // 良
    good: 0, // 可
    miss: 0, // 不可
    rolls: 0,
  });

  const noteStatesRef = useRef<Map<number, NoteRuntimeState>>(new Map());
  // Store performance.now() timestamps so flash fades crisply in <= 100ms even if audio paused/jittered
  const drumFlashRef = useRef<Record<DrumSide, number>>({
    kat_l: -99999,
    don_l: -99999,
    don_r: -99999,
    kat_r: -99999,
  });
  const judgePopupRef = useRef<JudgePopup | null>(null);
  const flyingRef = useRef<FlyingNoteFx[]>([]);
  const ringsRef = useRef<HitRingFx[]>([]);
  const particlesRef = useRef<SparkParticle[]>([]);
  const rollPopupRef = useRef<{ count: number; lastMs: number }>({ count: 0, lastMs: -99999 });
  const lastAutoRollTickRef = useRef<number>(-99999);
  const lastAutoAltRef = useRef<number>(0);
  const lastHapticRef = useRef<number>(0);
  const lastBigNoteRef = useRef<BigNoteDualCandidate | null>(null);
  const activePointersRef = useRef<Map<number, PointerTrack>>(new Map());

  const totalDurMs = Math.max(beatmap.durationMs, audioBuffer.duration * 1000);
  const hitWindows = getTaikoHitWindows(beatmap.od);
  const greatWindow = hitWindows.great; // ±25ms ~ ±35ms
  const goodWindow = hitWindows.good; // ±75ms ~ ±90ms
  const badWindow = hitWindows.bad; // ±110ms ~ ±125ms

  const totalJudgeable = Math.max(
    1,
    beatmap.notes.filter(
      (n) => n.kind !== 'drumroll' && n.kind !== 'big_drumroll' && n.kind !== 'balloon'
    ).length
  );

  // Measure barline timestamps from uninherited timing points
  const barlinesRef = useRef<number[]>([]);
  useEffect(() => {
    const bars: number[] = [];
    const uninherited = beatmap.timingPoints.filter((tp) => tp.uninherited && tp.beatLength > 0);
    if (uninherited.length === 0) {
      const bl = 60000 / Math.max(40, beatmap.bpm || 140);
      for (let t = 0; t <= totalDurMs; t += bl * 4) bars.push(t);
    } else {
      for (let i = 0; i < uninherited.length; i++) {
        const tp = uninherited[i];
        const nextTime = i + 1 < uninherited.length ? uninherited[i + 1].time : totalDurMs;
        const measureMs = tp.beatLength * Math.max(1, tp.meter || 4);
        if (measureMs < 150) continue;
        let t = tp.time;
        while (t < nextTime && bars.length < 1500) {
          if (t >= -1500) bars.push(t);
          t += measureMs;
        }
      }
    }
    barlinesRef.current = bars;
  }, [beatmap, totalDurMs]);

  useEffect(() => {
    if (!coverUrl) {
      bgImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      bgImgRef.current = img;
      bgCacheRef.current = null;
    };
    img.onerror = () => {
      const retry = new Image();
      retry.referrerPolicy = 'no-referrer';
      retry.onload = () => {
        bgImgRef.current = retry;
        bgCacheRef.current = null;
      };
      retry.src = coverUrl;
    };
    img.src = coverUrl;
  }, [coverUrl]);

  const stopAudio = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // already stopped
      }
      sourceNodeRef.current = null;
    }
    audioScheduledRef.current = false;
  }, []);

  const clearResumeCountdown = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearInterval(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    resumeCountdownRef.current = null;
    setResumeCountdown(null);
  }, []);

  // Sole timeline source: Web Audio hardware clock (AudioContext.currentTime) — zero frame-dt drift
  const getRawSongMs = useCallback((): number => {
    if (pausedRef.current || !audioScheduledRef.current) {
      return pauseRawMsRef.current;
    }
    const ctx = rhythmAudio.ensureContext();
    return (
      rawAnchorSongMsRef.current +
      (ctx.currentTime - rawAnchorCtxTimeRef.current) * 1000 * modsRef.current.speedMultiplier
    );
  }, []);

  const getCurrentSongMs = useCallback((): number => {
    return getRawSongMs() - modsRef.current.audioOffsetMs;
  }, [getRawSongMs]);

  const schedulePlaybackFrom = useCallback(
    (rawFromMs: number) => {
      stopAudio();
      const ctx = rhythmAudio.ensureContext();
      if (!rhythmAudio.bgmGain) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      if (ctx.state !== 'running') {
        pauseRawMsRef.current = rawFromMs;
        setNeedsAudioUnlock(true);
        return;
      }
      setNeedsAudioUnlock(false);
      const speed = modsRef.current.speedMultiplier;
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = speed;
      source.connect(rhythmAudio.bgmGain);

      const leadMs = Math.max(0, -rawFromMs);
      const lookaheadSec = 0.04;
      const now = ctx.currentTime;
      if (leadMs > 0) {
        const delaySec = Math.max(0.02, leadMs / (1000 * speed));
        rawAnchorCtxTimeRef.current = now + delaySec;
        rawAnchorSongMsRef.current = 0;
        source.start(now + delaySec, 0);
      } else {
        const offsetSec = Math.max(0, (rawFromMs + lookaheadSec * 1000 * speed) / 1000);
        if (offsetSec < audioBuffer.duration) {
          rawAnchorCtxTimeRef.current = now + lookaheadSec;
          rawAnchorSongMsRef.current = offsetSec * 1000;
          source.start(now + lookaheadSec, offsetSec);
        } else {
          rawAnchorCtxTimeRef.current = now;
          rawAnchorSongMsRef.current = rawFromMs;
        }
      }
      sourceNodeRef.current = source;
      audioScheduledRef.current = true;
    },
    [audioBuffer, stopAudio]
  );

  const resetAndStart = useCallback(() => {
    clearResumeCountdown();
    stopAudio();
    finishedRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    setShowCalibrator(false);
    statsRef.current = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      soul: 0,
      great: 0,
      good: 0,
      miss: 0,
      rolls: 0,
    };
    noteStatesRef.current.clear();
    activePointersRef.current.clear();
    flyingRef.current = [];
    ringsRef.current = [];
    particlesRef.current = [];
    judgePopupRef.current = null;
    lastBigNoteRef.current = null;
    rollPopupRef.current = { count: 0, lastMs: -99999 };
    pauseRawMsRef.current = -1500;
    schedulePlaybackFrom(-1500);
  }, [clearResumeCountdown, schedulePlaybackFrom, stopAudio]);

  const finishGame = useCallback(
    (cleared: boolean) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      clearResumeCountdown();
      stopAudio();
      const s = statsRef.current;
      const total = s.great + s.good + s.miss;
      const acc = total > 0 ? ((s.great + s.good * 0.5) / total) * 100 : 100;
      let grade: PlayResult['grade'] = 'D';
      if (acc >= 100 && s.miss === 0) grade = 'SS';
      else if (acc >= 93 && s.miss === 0) grade = 'S';
      else if (acc >= 85) grade = 'A';
      else if (acc >= 75) grade = 'B';
      else if (acc >= 60) grade = 'C';

      onFinish({
        id: `taiko-${Date.now()}`,
        engine: 'taiko',
        title: beatmap.title,
        artist: beatmap.artist,
        difficulty: beatmap.version,
        coverUrl,
        score: Math.round(s.score),
        maxCombo: s.maxCombo,
        accuracy: acc,
        grade,
        perfect: s.great,
        great: s.good,
        good: s.rolls,
        bad: 0,
        miss: s.miss,
        cleared:
          cleared &&
          (modsRef.current.noFail || s.soul >= 75 || s.miss < Math.max(5, totalJudgeable * 0.35)),
        autoPlay: modsRef.current.autoPlay,
        playedAt: Date.now(),
      });
    },
    [beatmap, clearResumeCountdown, coverUrl, onFinish, stopAudio, totalJudgeable]
  );

  const togglePause = useCallback(() => {
    if (finishedRef.current || showCalibratorRef.current) return;
    if (resumeCountdownRef.current !== null) {
      clearResumeCountdown();
      pausedRef.current = true;
      setPaused(true);
      return;
    }
    if (!pausedRef.current) {
      pauseRawMsRef.current = getRawSongMs();
      stopAudio();
      pausedRef.current = true;
      activePointersRef.current.clear();
      setPaused(true);
      return;
    }
    // Resume with 3-2-1 countdown
    pausedRef.current = true;
    setPaused(false);
    let step = 3;
    resumeCountdownRef.current = step;
    setResumeCountdown(step);
    rhythmAudio.playCountdownBeep(false);
    resumeTimerRef.current = window.setInterval(() => {
      step -= 1;
      if (step <= 0) {
        clearResumeCountdown();
        pausedRef.current = false;
        rhythmAudio.playCountdownBeep(true);
        schedulePlaybackFrom(pauseRawMsRef.current);
      } else {
        resumeCountdownRef.current = step;
        setResumeCountdown(step);
        rhythmAudio.playCountdownBeep(false);
      }
    }, 680);
  }, [clearResumeCountdown, getRawSongMs, schedulePlaybackFrom, stopAudio]);

  // Unified Taiko no Tatsujin arcade geometry (top crimson band + soul gauge, middle score box & charcoal lane + ticker strip, bottom festival stage & realistic drum)
  const getLayout = useCallback((w: number, h: number) => {
    const isPortrait = h > w * 1.05;
    const isCompactLand = w >= h && h <= 500;

    const headerH = isCompactLand
      ? Math.max(66, Math.min(98, h * 0.21))
      : isPortrait
        ? Math.max(108, Math.min(138, h * 0.165))
        : Math.max(96, Math.min(156, h * 0.235));

    const trackHeight = isCompactLand
      ? Math.max(76, Math.min(108, h * 0.23))
      : isPortrait
        ? Math.max(92, Math.min(126, h * 0.155))
        : Math.max(106, Math.min(152, h * 0.22));

    const tickerH = isCompactLand ? 18 : isPortrait ? 20 : 24;
    const trackTop = headerH;
    const trackBottom = trackTop + trackHeight;
    const laneAreaBottom = trackBottom + tickerH;
    const trackCenterY = trackTop + trackHeight / 2;

    const leftPanelW = isPortrait
      ? Math.max(90, Math.min(124, w * 0.24))
      : Math.max(146, Math.min(256, w * 0.24));

    const noteBaseRadius = Math.max(18, Math.min(34, trackHeight * 0.29));
    const receptorX = leftPanelW + Math.max(noteBaseRadius * 1.65, isPortrait ? 38 : 66);
    const pxPerMs = Math.max(0.28, Math.min(0.68, (w - receptorX) / 1450));

    const ribbonH = isCompactLand ? 12 : isPortrait ? 14 : 18;
    const stageTop = laneAreaBottom;
    const stageH = Math.max(140, h - stageTop - ribbonH);

    // Large ergonomic realistic Taiko drum positioned in the lower festival stage
    const drumMaxByWidth = isPortrait ? w * 0.43 : Math.min(w * 0.25, 270);
    const drumMaxByHeight = isCompactLand
      ? stageH * 0.92
      : isPortrait
        ? stageH * 0.45
        : stageH * 0.72;
    const drumRadius = Math.max(88, Math.min(drumMaxByWidth, drumMaxByHeight));
    const drumCx = w * 0.5;
    const drumCy = isCompactLand
      ? h - ribbonH - drumRadius * 0.14
      : isPortrait
        ? Math.min(h - ribbonH - drumRadius * 0.92, stageTop + stageH * 0.58)
        : h - ribbonH - drumRadius * 0.66;
    const innerDonRadius = drumRadius * 0.7; // Keep exact 70% radius for Don

    return {
      isPortrait,
      isCompactLand,
      headerH,
      trackHeight,
      trackTop,
      trackBottom,
      tickerH,
      laneAreaBottom,
      trackCenterY,
      leftPanelW,
      receptorX,
      noteBaseRadius,
      pxPerMs,
      ribbonH,
      stageTop,
      stageH,
      drumCx,
      drumCy,
      drumRadius,
      innerDonRadius,
    };
  }, []);

  // Zone classifier:
  // - Inside 70% radius of drum: Left half = don_l, Right half = don_r
  // - Outer rim AND ALL blank screen area outside the drum: Left half = kat_l, Right half = kat_r
  const classifyTouchZone = useCallback(
    (localX: number, localY: number): DrumSide => {
      const w = Math.max(1, canvasRectRef.current.width);
      const h = Math.max(1, canvasRectRef.current.height);
      const g = getLayout(w, h);
      const dx = localX - g.drumCx;
      const dy = localY - g.drumCy;
      const dist = Math.hypot(dx, dy);
      if (dist <= g.innerDonRadius) {
        return dx < 0 ? 'don_l' : 'don_r';
      }
      return localX < g.drumCx ? 'kat_l' : 'kat_r';
    },
    [getLayout]
  );

  const getOrCreateNoteState = (id: number): NoteRuntimeState => {
    let st = noteStatesRef.current.get(id);
    if (!st) {
      st = { judged: false, rollHits: 0 };
      noteStatesRef.current.set(id, st);
    }
    return st;
  };

  const getScoreTargetPos = useCallback(
    (w: number) => {
      const h = Math.max(240, canvasRectRef.current.height || 600);
      const g = getLayout(w, h);
      return {
        x: g.leftPanelW * 0.52,
        y: g.trackTop + Math.max(18, g.trackHeight * 0.22),
      };
    },
    [getLayout]
  );

  const triggerHitFx = useCallback(
    (kind: 'don' | 'kat', big: boolean, great: boolean, songMs: number) => {
      const rect = canvasRectRef.current;
      const w = Math.max(320, rect.width || 400);
      const h = Math.max(240, rect.height || 600);
      const g = getLayout(w, h);
      const target = getScoreTargetPos(w);

      ringsRef.current.push({
        x: g.receptorX,
        y: g.trackCenterY,
        color: great ? '#FDE047' : kind === 'don' ? taikoThemeRef.current.donColor : taikoThemeRef.current.katColor,
        big,
        createdAtMs: songMs,
      });

      // Spawn crisp spark particles on Great (良) or big hits
      const sparkCount = great ? (big ? 16 : 11) : big ? 8 : 5;
      const sparkPalette =
        kind === 'don'
          ? ['#FEF08A', '#FB7185', '#F97316', '#FFFFFF']
          : ['#FEF08A', '#38BDF8', '#7DD3FC', '#FFFFFF'];
      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.45;
        const speed = (great ? 180 : 120) * (0.55 + Math.random() * 0.85) * (big ? 1.25 : 1);
        particlesRef.current.push({
          x: g.receptorX,
          y: g.trackCenterY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: sparkPalette[i % sparkPalette.length],
          size: great ? 3 + Math.random() * 3.5 : 2 + Math.random() * 2.5,
          lifeMs: great ? 280 + Math.random() * 140 : 210 + Math.random() * 90,
          createdAtMs: songMs,
        });
      }

      // On 良 (Great) or drumroll hits, note flies along parabolic arc toward top-right score area
      flyingRef.current.push({
        kind,
        big,
        great,
        startX: g.receptorX,
        startY: g.trackCenterY,
        targetX: target.x,
        targetY: target.y,
        createdAtMs: songMs,
      });

      if (ringsRef.current.length > 28) ringsRef.current.shift();
      if (flyingRef.current.length > 28) flyingRef.current.shift();
      if (particlesRef.current.length > 140) {
        particlesRef.current.splice(0, particlesRef.current.length - 140);
      }
    },
    [getLayout, getScoreTargetPos]
  );

  const hasActiveRollOrBalloon = useCallback(
    (songMs: number): boolean => {
      for (const n of beatmap.notes) {
        if (n.kind === 'balloon') {
          const st = noteStatesRef.current.get(n.id);
          if (!st?.judged && songMs >= n.timeMs - 90 && songMs <= n.endTimeMs + 90) return true;
        } else if (n.kind === 'drumroll' || n.kind === 'big_drumroll') {
          if (songMs >= n.timeMs - 60 && songMs <= n.endTimeMs + 60) return true;
        }
      }
      return false;
    },
    [beatmap.notes]
  );

  const maybeVibrate = useCallback((isRoll = false, big = false) => {
    const nowPerf = performance.now();
    if (isRoll && nowPerf - lastHapticRef.current < 48) return;
    lastHapticRef.current = nowPerf;
    triggerHaptic(modsRef.current.hapticsEnabled, big ? 15 : 12);
  }, []);

  const strikeDrum = useCallback(
    (side: DrumSide, isAuto = false, fromSlide = false) => {
      if (finishedRef.current || pausedRef.current || resumeCountdownRef.current !== null) return;
      const isDon = side === 'don_l' || side === 'don_r';
      const songMs = getCurrentSongMs();
      const nowPerf = performance.now();
      drumFlashRef.current[side] = nowPerf;

      if (!isAuto && !audioScheduledRef.current) {
        schedulePlaybackFrom(pauseRawMsRef.current);
      }

      // Ultra-low-latency pre-rendered PCM audio playback
      if (isDon) {
        rhythmAudio.playTaikoDon(false);
      } else {
        rhythmAudio.playTaikoKat(false);
      }

      if (!isAuto && modsRef.current.autoPlay) return;

      // 1. Check active Balloon (氣球) first
      for (const n of beatmap.notes) {
        if (n.kind !== 'balloon') continue;
        const st = getOrCreateNoteState(n.id);
        if (st.judged) continue;
        if (songMs >= n.timeMs - 90 && songMs <= n.endTimeMs + 90) {
          st.rollHits += 1;
          statsRef.current.rolls += 1;
          statsRef.current.score += 300;
          const req = n.hitsRequired || 10;
          rollPopupRef.current = { count: Math.max(0, req - st.rollHits), lastMs: songMs };
          triggerHitFx(isDon ? 'don' : 'kat', false, true, songMs);
          if (!isAuto) maybeVibrate(fromSlide, false);
          if (st.rollHits >= req) {
            st.judged = true;
            st.balloonPopped = true;
            statsRef.current.score += 5000;
            statsRef.current.soul = Math.min(100, statsRef.current.soul + 4);
            rhythmAudio.playTaikoBalloonPop();
            if (!isAuto) maybeVibrate(false, true);
            judgePopupRef.current = {
              label: '良',
              sub: '破裂 +5000',
              color: '#FACC15',
              createdAtMs: songMs,
            };
          }
          return;
        }
      }

      // 2. Check active Drumroll (連打 / yellow bar)
      for (const n of beatmap.notes) {
        if (n.kind !== 'drumroll' && n.kind !== 'big_drumroll') continue;
        if (songMs >= n.timeMs - 60 && songMs <= n.endTimeMs + 60) {
          const st = getOrCreateNoteState(n.id);
          st.rollHits += 1;
          statsRef.current.rolls += 1;
          const isBigRoll = n.kind === 'big_drumroll';
          statsRef.current.score += isBigRoll ? 350 : 200;
          statsRef.current.soul = Math.min(100, statsRef.current.soul + 0.35);
          rollPopupRef.current = { count: st.rollHits, lastMs: songMs };
          triggerHitFx(isDon ? 'don' : 'kat', isBigRoll, isBigRoll, songMs);
          if (!isAuto) maybeVibrate(true, isBigRoll);
          return;
        }
      }

      // Slide friction is strictly for drumrolls & balloons, never single notes
      if (fromSlide) return;

      // 3. Check 30ms Dual-Finger Bonus on a just-hit Big Note (大咚 / 大咔)
      const prevBig = lastBigNoteRef.current;
      if (
        prevBig &&
        !prevBig.bonusClaimed &&
        prevBig.isDon === isDon &&
        Math.abs(songMs - prevBig.hitSongMs) <= DUAL_TAP_WINDOW_MS
      ) {
        prevBig.bonusClaimed = true;
        const comboMult = 1 + Math.min(1, statsRef.current.combo / 50) * 0.5;
        statsRef.current.score += Math.round(1000 * comboMult);
        if (isDon) rhythmAudio.playTaikoDon(true);
        else rhythmAudio.playTaikoKat(true);
        if (!isAuto) maybeVibrate(false, true);
        judgePopupRef.current = {
          label: '良',
          sub: '雙擊加成!',
          color: '#FEF08A',
          createdAtMs: songMs,
        };
        triggerHitFx(isDon ? 'don' : 'kat', true, true, songMs);
        return;
      }

      if (!isAuto) maybeVibrate(false, false);

      // 4. Input priority (防搶拍): ALWAYS pick the EARLIEST unjudged note within badWindow
      let candidate: TaikoNote | null = null;
      for (const n of beatmap.notes) {
        if (n.kind === 'drumroll' || n.kind === 'big_drumroll' || n.kind === 'balloon') continue;
        const st = noteStatesRef.current.get(n.id);
        if (st?.judged) continue;
        const dt = n.timeMs - songMs;
        if (dt > badWindow) break; // notes are sorted ascending by timeMs
        if (dt < -badWindow) continue;
        candidate = n;
        break;
      }

      if (!candidate) return;
      const absDt = Math.abs(candidate.timeMs - songMs);
      const st = getOrCreateNoteState(candidate.id);
      const wantsDon = candidate.kind === 'don' || candidate.kind === 'big_don';
      const isBig = candidate.kind === 'big_don' || candidate.kind === 'big_kat';
      const colorMatched = wantsDon === isDon;
      const s = statsRef.current;

      if (!colorMatched) {
        if (absDt <= goodWindow + 15) {
          st.judged = true;
          s.miss += 1;
          s.combo = 0;
          s.soul = Math.max(0, s.soul - 3.5);
          judgePopupRef.current = {
            label: '不可',
            sub: wantsDon ? '請敲紅面' : '請敲藍邊',
            color: '#94A3B8',
            createdAtMs: songMs,
          };
        }
        return;
      }

      st.judged = true;
      st.hitTime = songMs;
      st.hitIsDon = wantsDon;

      if (isBig) {
        if (wantsDon) rhythmAudio.playTaikoDon(true);
        else rhythmAudio.playTaikoKat(true);
        lastBigNoteRef.current = {
          noteId: candidate.id,
          isDon: wantsDon,
          hitSongMs: songMs,
          bonusClaimed: false,
        };
      }

      const comboMult = 1 + Math.min(1, s.combo / 50) * 0.5;
      // Mobile-friendly big note rule: single tap immediately earns 2x score!
      const bigMult = isBig ? 2 : 1;

      if (absDt <= greatWindow) {
        s.great += 1;
        s.combo += 1;
        s.maxCombo = Math.max(s.maxCombo, s.combo);
        s.score += Math.round(1000 * comboMult * bigMult);
        s.soul = Math.min(100, s.soul + (100 / totalJudgeable) * 1.45);
        judgePopupRef.current = {
          label: '良',
          sub: isBig ? '大音符 ×2' : '',
          color: '#FDE047',
          createdAtMs: songMs,
        };
        triggerHitFx(wantsDon ? 'don' : 'kat', isBig, true, songMs);
      } else if (absDt <= goodWindow) {
        s.good += 1;
        s.combo += 1;
        s.maxCombo = Math.max(s.maxCombo, s.combo);
        s.score += Math.round(500 * comboMult * bigMult);
        s.soul = Math.min(100, s.soul + (100 / totalJudgeable) * 0.8);
        judgePopupRef.current = {
          label: '可',
          sub: candidate.timeMs - songMs > 0 ? '早' : '慢',
          color: '#F8FAFC',
          createdAtMs: songMs,
        };
        triggerHitFx(wantsDon ? 'don' : 'kat', isBig, false, songMs);
      } else {
        s.miss += 1;
        s.combo = 0;
        s.soul = Math.max(0, s.soul - 3.2);
        judgePopupRef.current = {
          label: '不可',
          sub: candidate.timeMs - songMs > 0 ? '過早' : '過慢',
          color: '#FB7185',
          createdAtMs: songMs,
        };
      }
    },
    [
      badWindow,
      beatmap.notes,
      getCurrentSongMs,
      goodWindow,
      greatWindow,
      maybeVibrate,
      schedulePlaybackFrom,
      totalJudgeable,
      triggerHitFx,
    ]
  );

  // Start playback immediately on mount
  useEffect(() => {
    resetAndStart();
    return () => {
      clearResumeCountdown();
      stopAudio();
    };
  }, [resetAndStart, clearResumeCountdown, stopAudio]);

  // Keyboard support (D/K Kat, F/J Don, ArrowLeft/Z Kat, ArrowRight/X Don)
  useEffect(() => {
    const mapKey = (code: string): DrumSide | null => {
      if (code === 'KeyD' || code === 'KeyZ' || code === 'ArrowLeft') return 'kat_l';
      if (code === 'KeyF' || code === 'KeyX') return 'don_l';
      if (code === 'KeyJ' || code === 'KeyC') return 'don_r';
      if (code === 'KeyK' || code === 'KeyV' || code === 'ArrowRight') return 'kat_r';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (showCalibratorRef.current) return;
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'Space') {
        e.preventDefault();
        togglePause();
        return;
      }
      const side = mapKey(e.code);
      if (side) {
        e.preventDefault();
        strikeDrum(side, false, false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [strikeDrum, togglePause]);

  // Multi-touch pointer handlers directly on the canvas (PointerDown first frame, independent pointerId tracking, friction slide on rolls)
  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const side = classifyTouchZone(localX, localY);
    activePointersRef.current.set(e.pointerId, {
      side,
      x: localX,
      y: localY,
      lastRollMs: performance.now(),
      distAccum: 0,
    });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    strikeDrum(side, false, false);
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const track = activePointersRef.current.get(e.pointerId);
    if (!track) return;
    if (finishedRef.current || pausedRef.current || resumeCountdownRef.current !== null) return;

    const songMs = getCurrentSongMs();
    if (!hasActiveRollOrBalloon(songMs)) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const dist = Math.hypot(localX - track.x, localY - track.y);
    track.x = localX;
    track.y = localY;
    track.distAccum += dist;

    const nextSide = classifyTouchZone(localX, localY);
    const nowPerf = performance.now();
    const crossedZone = nextSide !== track.side;

    if (
      nowPerf - track.lastRollMs >= ROLL_SLIDE_COOLDOWN_MS &&
      (crossedZone || track.distAccum >= ROLL_SLIDE_STEP_PX)
    ) {
      track.side = nextSide;
      track.distAccum = 0;
      track.lastRollMs = nowPerf;
      strikeDrum(nextSide, false, true);
    }
  };

  const handleSurfacePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
  };

  // Main 60/120fps render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastHudUpdate = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasRectRef.current = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      const tw = Math.max(1, Math.round(rect.width * dpr));
      const th = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Cute arcade Don/Kat face note (or custom drawn skin asset when provided!)
    const drawNoteFace = (
      x: number,
      y: number,
      radius: number,
      fill: string,
      highlight: string,
      big: boolean,
      customImg?: HTMLImageElement | null
    ) => {
      if (customImg) {
        ctx.save();
        ctx.drawImage(customImg, x - radius, y - radius, radius * 2, radius * 2);
        ctx.restore();
        return;
      }

      const tt = taikoThemeRef.current;
      const isPixel = tt.motifKind === 'pixel';
      if (isPixel) {
        // Stepped crisp pixel arcade note face
        const d = radius * 2;
        const step = Math.max(3, Math.round(radius * 0.28));
        const px = x - radius;
        const py = y - radius;
        ctx.fillStyle = big ? '#FEF3C7' : '#F8F3E6';
        ctx.fillRect(px + step, py, d - step * 2, d);
        ctx.fillRect(px, py + step, d, d - step * 2);
        ctx.fillStyle = fill;
        const pad = Math.max(3, radius * 0.2);
        ctx.fillRect(px + pad + step * 0.4, py + pad, d - pad * 2 - step * 0.8, d - pad * 2);
        ctx.fillRect(px + pad, py + pad + step * 0.4, d - pad * 2, d - pad * 2 - step * 0.8);
        // Pixel eyes & mouth
        const es = Math.max(2, Math.round(radius * 0.16));
        ctx.fillStyle = '#111111';
        ctx.fillRect(x - radius * 0.34, y - es, es, es);
        ctx.fillRect(x + radius * 0.34 - es, y - es, es, es);
        ctx.fillRect(x - es, y + es * 0.7, es * 2, Math.max(2, es * 0.7));
        return;
      }

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = big ? '#FEF3C7' : '#F8F3E6';
      ctx.fill();
      ctx.lineWidth = Math.max(2, radius * 0.11);
      ctx.strokeStyle = '#111111';
      ctx.stroke();

      const innerR = radius * 0.79;
      ctx.beginPath();
      ctx.arc(x, y, innerR, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, radius * 0.05);
      ctx.strokeStyle = 'rgba(17,17,17,0.75)';
      ctx.stroke();

      // Glossy top-left sheen
      ctx.beginPath();
      ctx.arc(x, y - innerR * 0.22, innerR * 0.62, Math.PI * 1.15, Math.PI * 1.85);
      ctx.strokeStyle = highlight;
      ctx.lineWidth = Math.max(1.5, radius * 0.075);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Cute eyes
      const eyeOffsetX = innerR * 0.34;
      const eyeY = y - innerR * 0.08;
      const eyeR = Math.max(1.9, innerR * 0.13);
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.arc(x - eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.arc(x + eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();

      // Adorable ω cat mouth
      const mouthY = y + innerR * 0.06;
      const mw = innerR * 0.16;
      ctx.beginPath();
      ctx.arc(x - mw * 0.85, mouthY, mw * 0.85, 0.08 * Math.PI, 0.96 * Math.PI);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = Math.max(1.4, innerR * 0.085);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + mw * 0.85, mouthY, mw * 0.85, 0.04 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
    };

    // Cached offscreen bespoke Taiko stage world for EVERY skin!
    const getStageCache = (w: number, h: number, g: ReturnType<typeof getLayout>) => {
      const tt = taikoThemeRef.current;
      const rs = resolvedSkinRef.current;
      const customBgImg =
        customImgsRef.current.taikoBg ||
        (rs.bgMode === 'custom' ? customImgsRef.current.background : null);
      const key = `${rs.id}:${tt.motifKind}:${customBgImg ? 'bg' : 'nobg'}:${Math.round(w)}x${Math.round(h)}:${Math.round(g.headerH)}:${Math.round(g.trackHeight)}:${Math.round(g.leftPanelW)}`;
      if (stageCacheRef.current && stageCacheRef.current.key === key) {
        return stageCacheRef.current.canvas;
      }
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(w));
      off.height = Math.max(1, Math.round(h));
      const oc = off.getContext('2d');
      if (!oc) return off;

      const motif = tt.motifKind;
      const shrineCx = w * 0.5;
      const shrineCy = g.stageTop + g.stageH * 0.48;

      // A) Top Themed Pattern Header
      const hdrGrad = oc.createLinearGradient(0, 0, 0, g.headerH);
      hdrGrad.addColorStop(0, tt.headerTop);
      hdrGrad.addColorStop(1, tt.headerBottom);
      oc.fillStyle = hdrGrad;
      oc.fillRect(0, 0, w, g.headerH);

      oc.save();
      if (motif === 'matsuri') {
        oc.fillStyle = 'rgba(0,0,0,0.14)';
        for (let x = 0; x < w; x += 48) oc.fillRect(x, 0, 2, g.headerH);
        oc.globalAlpha = 0.24;
        const step = g.isPortrait ? 88 : 132;
        for (let x = 44; x < w + step; x += step) {
          const my = g.headerH * 0.56;
          oc.fillStyle = tt.motifColor;
          for (let k = -2; k <= 2; k++) {
            oc.save();
            oc.translate(x + 30, my + 18);
            oc.rotate(k * 0.28 - 0.15);
            oc.beginPath();
            oc.ellipse(0, -18, 7, 26, 0, 0, Math.PI * 2);
            oc.fill();
            oc.restore();
          }
          oc.fillStyle = tt.motifAccent;
          for (let p = 0; p < 5; p++) {
            const ang = (p / 5) * Math.PI * 2;
            oc.beginPath();
            oc.arc(x + Math.cos(ang) * 14, my - 20 + Math.sin(ang) * 14, 9, 0, Math.PI * 2);
            oc.fill();
          }
        }
      } else if (motif === 'sakura') {
        oc.globalAlpha = 0.28;
        const step = g.isPortrait ? 72 : 108;
        for (let x = 28; x < w + step; x += step) {
          const my = g.headerH * (0.34 + ((x * 7) % 30) / 100);
          oc.fillStyle = tt.motifColor;
          for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
            oc.save();
            oc.translate(x + Math.cos(a) * 12, my + Math.sin(a) * 12);
            oc.rotate(a);
            oc.beginPath();
            oc.ellipse(0, 0, 10, 6, 0, 0, Math.PI * 2);
            oc.fill();
            oc.restore();
          }
          oc.fillStyle = tt.motifAccent;
          oc.beginPath();
          oc.arc(x, my, 4.5, 0, Math.PI * 2);
          oc.fill();
        }
      } else if (motif === 'snow') {
        oc.globalAlpha = 0.34;
        oc.strokeStyle = tt.motifColor;
        oc.lineWidth = 2;
        for (let x = 36; x < w; x += 92) {
          const cy = g.headerH * ((x * 13) % 2 === 0 ? 0.35 : 0.62);
          const sr = 14 + ((x * 5) % 8);
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI) / 3;
            oc.beginPath();
            oc.moveTo(x - Math.cos(a) * sr, cy - Math.sin(a) * sr);
            oc.lineTo(x + Math.cos(a) * sr, cy + Math.sin(a) * sr);
            oc.stroke();
          }
        }
      } else if (motif === 'cyber') {
        oc.strokeStyle = 'rgba(56, 189, 248, 0.25)';
        oc.lineWidth = 1;
        for (let x = 0; x < w; x += 36) {
          oc.beginPath();
          oc.moveTo(x, 0);
          oc.lineTo(x, g.headerH);
          oc.stroke();
        }
        oc.strokeStyle = 'rgba(232, 121, 249, 0.28)';
        oc.beginPath();
        oc.moveTo(0, g.headerH * 0.55);
        for (let x = 0; x < w; x += 80) {
          oc.lineTo(x + 28, g.headerH * 0.55);
          oc.lineTo(x + 42, g.headerH * 0.28);
          oc.lineTo(x + 80, g.headerH * 0.28);
        }
        oc.stroke();
      } else if (motif === 'ocean') {
        oc.strokeStyle = 'rgba(153, 246, 228, 0.26)';
        oc.lineWidth = 2;
        for (let y = 18; y < g.headerH + 20; y += 22) {
          for (let x = 0; x < w + 48; x += 48) {
            oc.beginPath();
            oc.arc(x + ((y / 22) % 2 === 0 ? 0 : 24), y, 24, Math.PI, Math.PI * 2);
            oc.stroke();
          }
        }
      } else if (motif === 'pixel') {
        oc.fillStyle = 'rgba(255,255,255,0.06)';
        for (let x = 0; x < w; x += 16) oc.fillRect(x, 0, 1, g.headerH);
        for (let y = 0; y < g.headerH; y += 16) oc.fillRect(0, y, w, 1);
        oc.fillStyle = 'rgba(250, 204, 21, 0.22)';
        for (let x = 32; x < w; x += 112) {
          oc.fillRect(x, 16, 12, 12);
          oc.fillRect(x + 12, 28, 8, 8);
        }
      } else if (motif === 'bamboo') {
        oc.strokeStyle = 'rgba(110, 231, 183, 0.22)';
        oc.lineWidth = 5;
        for (let x = 36; x < w; x += 120) {
          oc.beginPath();
          oc.moveTo(x, g.headerH);
          oc.lineTo(x + 18, 0);
          oc.stroke();
          oc.fillStyle = 'rgba(190, 242, 100, 0.25)';
          oc.beginPath();
          oc.ellipse(x + 22, g.headerH * 0.42, 16, 5, -0.4, 0, Math.PI * 2);
          oc.fill();
        }
      } else if (motif === 'gothic') {
        oc.strokeStyle = 'rgba(192, 132, 252, 0.22)';
        oc.lineWidth = 1.5;
        for (let x = -g.headerH; x < w + g.headerH; x += 34) {
          oc.beginPath();
          oc.moveTo(x, 0);
          oc.lineTo(x + g.headerH, g.headerH);
          oc.stroke();
          oc.beginPath();
          oc.moveTo(x + g.headerH, 0);
          oc.lineTo(x, g.headerH);
          oc.stroke();
        }
      } else {
        // classic iOS titanium ticks
        oc.fillStyle = 'rgba(255,255,255,0.08)';
        for (let x = 16; x < w; x += 28) oc.fillRect(x, g.headerH - 10, 1, 6);
      }
      oc.restore();

      // B) Bottom Dedicated Taiko Stage World per Skin
      const stageGrad = oc.createLinearGradient(0, g.stageTop, 0, h - g.ribbonH);
      stageGrad.addColorStop(0, tt.stageTop);
      stageGrad.addColorStop(0.5, tt.stageMid);
      stageGrad.addColorStop(1, tt.stageBottom);
      oc.fillStyle = stageGrad;
      oc.fillRect(0, g.stageTop, w, h - g.stageTop);

      // Optional custom user background image for Taiko stage
      if (customBgImg) {
        oc.save();
        oc.beginPath();
        oc.rect(0, g.stageTop, w, g.stageH);
        oc.clip();
        const iw = customBgImg.naturalWidth || customBgImg.width || 1;
        const ih = customBgImg.naturalHeight || customBgImg.height || 1;
        const scale = Math.max(w / iw, g.stageH / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        oc.globalAlpha = 0.62;
        oc.drawImage(customBgImg, (w - dw) / 2, g.stageTop + (g.stageH - dh) / 2, dw, dh);
        oc.restore();
      }

      // Central ambient glow radiating from behind drum
      oc.save();
      const centerGlow = oc.createRadialGradient(
        shrineCx,
        shrineCy,
        12,
        shrineCx,
        shrineCy,
        Math.max(w, g.stageH) * 0.72
      );
      centerGlow.addColorStop(0, `${tt.rayColor}55`);
      centerGlow.addColorStop(0.45, `${tt.rayColor}1A`);
      centerGlow.addColorStop(1, 'rgba(0,0,0,0)');
      oc.fillStyle = centerGlow;
      oc.fillRect(0, g.stageTop, w, g.stageH);

      // Diagonal theatrical rays
      oc.globalAlpha = motif === 'classic' ? 0.06 : 0.12;
      oc.fillStyle = tt.rayColor;
      for (let i = -3; i <= 3; i++) {
        oc.beginPath();
        oc.moveTo(shrineCx, g.stageTop);
        oc.lineTo(shrineCx + i * (w * 0.16) - 22, h - g.ribbonH);
        oc.lineTo(shrineCx + i * (w * 0.16) + 22, h - g.ribbonH);
        oc.closePath();
        oc.fill();
      }
      oc.restore();

      const drawLanternRow = (rowY: number, count: number, lw: number, lh: number) => {
        const span = Math.min(w * 0.66, count * (lw + 18));
        const startX = shrineCx - span / 2 + span / (count * 2);
        const step = span / count;
        for (let i = 0; i < count; i++) {
          const lx = startX + i * step;
          const lCol = tt.lanternColors[i % tt.lanternColors.length];
          const halo = oc.createRadialGradient(lx, rowY, 2, lx, rowY, lh * 1.45);
          halo.addColorStop(0, `${lCol}66`);
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          oc.fillStyle = halo;
          oc.beginPath();
          oc.arc(lx, rowY, lh * 1.45, 0, Math.PI * 2);
          oc.fill();

          oc.fillStyle = lCol;
          oc.strokeStyle = 'rgba(0,0,0,0.65)';
          oc.lineWidth = 1.6;
          oc.beginPath();
          oc.ellipse(lx, rowY, lw * 0.5, lh * 0.5, 0, 0, Math.PI * 2);
          oc.fill();
          oc.stroke();

          oc.fillStyle = 'rgba(255,255,255,0.36)';
          oc.beginPath();
          oc.ellipse(lx, rowY, lw * 0.25, lh * 0.3, 0, 0, Math.PI * 2);
          oc.fill();
        }
      };

      const drawCornerFan = (side: -1 | 1, inner: string, mid: string, outer: string, rib: string) => {
        const fx = side === -1 ? -14 : w + 14;
        const fy = h - g.ribbonH - 18;
        const fr = Math.min(w * 0.28, g.stageH * 0.72, 190);
        oc.save();
        oc.translate(fx, fy);
        oc.beginPath();
        oc.moveTo(0, 0);
        oc.arc(0, 0, fr, side === -1 ? -Math.PI * 0.55 : -Math.PI, side === -1 ? 0.05 : -Math.PI * 0.45);
        oc.closePath();
        const fanGrad = oc.createRadialGradient(0, 0, fr * 0.1, 0, 0, fr);
        fanGrad.addColorStop(0, inner);
        fanGrad.addColorStop(0.7, mid);
        fanGrad.addColorStop(1, outer);
        oc.fillStyle = fanGrad;
        oc.globalAlpha = 0.58;
        oc.fill();
        oc.strokeStyle = rib;
        oc.lineWidth = 2;
        for (let r = 0; r <= 7; r++) {
          const a =
            side === -1
              ? -Math.PI * 0.55 + (r / 7) * 0.6 * Math.PI
              : -Math.PI + (r / 7) * 0.55 * Math.PI;
          oc.beginPath();
          oc.moveTo(0, 0);
          oc.lineTo(Math.cos(a) * fr, Math.sin(a) * fr);
          oc.stroke();
        }
        oc.restore();
      };

      const drawPlaque = (py: number) => {
        const plaqueW = Math.min(104, w * 0.26);
        const plaqueH = Math.min(26, g.stageH * 0.11);
        oc.fillStyle = tt.plaqueBg;
        oc.strokeStyle = tt.plaqueBorder;
        oc.lineWidth = 2.4;
        oc.beginPath();
        oc.roundRect(shrineCx - plaqueW / 2, py, plaqueW, plaqueH, 4);
        oc.fill();
        oc.stroke();
        oc.fillStyle = tt.plaqueBorder;
        oc.font = `900 ${Math.max(9, Math.round(plaqueH * 0.48))}px "Outfit", sans-serif`;
        oc.textAlign = 'center';
        oc.textBaseline = 'middle';
        oc.fillText(tt.plaqueTitle, shrineCx, py + plaqueH * 0.53);
      };

      // Unique stage architecture & props per motif!
      if (motif === 'matsuri') {
        const roofW = Math.min(w * 0.56, 460);
        const roofH = Math.min(g.stageH * 0.22, 54);
        oc.fillStyle = '#7C2D12';
        oc.beginPath();
        oc.moveTo(shrineCx - roofW * 0.56, g.stageTop + roofH);
        oc.lineTo(shrineCx - roofW * 0.42, g.stageTop + 4);
        oc.lineTo(shrineCx + roofW * 0.42, g.stageTop + 4);
        oc.lineTo(shrineCx + roofW * 0.56, g.stageTop + roofH);
        oc.closePath();
        oc.fill();
        oc.fillStyle = '#D97706';
        oc.fillRect(shrineCx - roofW * 0.46, g.stageTop + roofH - 6, roofW * 0.92, 6);
        drawPlaque(g.stageTop + roofH + 5);
        drawLanternRow(g.stageTop + roofH + 46, g.isPortrait ? 5 : 9, 18, 26);
        drawLanternRow(g.stageTop + roofH + 86, g.isPortrait ? 4 : 7, 15, 22);
        drawCornerFan(-1, '#F59E0B', '#FACC15', '#D97706', '#92400E');
        drawCornerFan(1, '#F59E0B', '#FACC15', '#D97706', '#92400E');
      } else if (motif === 'sakura') {
        // Vermilion Torii gate silhouette center
        const tw = Math.min(w * 0.52, 360);
        const ty = g.stageTop + 26;
        oc.fillStyle = '#BE123C';
        oc.fillRect(shrineCx - tw * 0.34, ty + 14, 14, g.stageH);
        oc.fillRect(shrineCx + tw * 0.34 - 14, ty + 14, 14, g.stageH);
        oc.fillRect(shrineCx - tw * 0.48, ty + 4, tw * 0.96, 14);
        oc.fillRect(shrineCx - tw * 0.42, ty + 38, tw * 0.84, 10);
        drawPlaque(ty + 18);
        // Lush overhanging cherry blossom clusters flanking left & right
        oc.save();
        for (const side of [-1, 1] as const) {
          for (let i = 0; i < 16; i++) {
            const bx = side === -1 ? (i * 22) % (w * 0.34) : w - ((i * 22) % (w * 0.34));
            const by = g.stageTop + 14 + ((i * 37) % Math.max(40, g.stageH * 0.46));
            const br = 16 + (i % 4) * 8;
            oc.fillStyle = i % 3 === 0 ? 'rgba(255,241,242,0.52)' : i % 3 === 1 ? 'rgba(249,168,212,0.55)' : 'rgba(251,113,133,0.45)';
            oc.beginPath();
            oc.arc(bx, by, br, 0, Math.PI * 2);
            oc.fill();
          }
        }
        oc.restore();
        drawLanternRow(g.stageTop + 98, g.isPortrait ? 5 : 8, 16, 22);
        drawCornerFan(-1, '#FDA4AF', '#FCE7F3', '#F43F5E', '#9D174D');
        drawCornerFan(1, '#FDA4AF', '#FCE7F3', '#F43F5E', '#9D174D');
      } else if (motif === 'snow') {
        // Snowy pine trees & warm chalet roof
        const drawPine = (px: number, baseH: number, pw: number) => {
          oc.fillStyle = '#0F4C3A';
          for (let t = 0; t < 3; t++) {
            const yTop = h - g.ribbonH - baseH + t * (baseH * 0.28);
            const tw = pw * (0.65 + t * 0.22);
            oc.beginPath();
            oc.moveTo(px, yTop);
            oc.lineTo(px - tw * 0.5, yTop + baseH * 0.42);
            oc.lineTo(px + tw * 0.5, yTop + baseH * 0.42);
            oc.closePath();
            oc.fill();
            // Snow cap
            oc.fillStyle = 'rgba(248,250,252,0.72)';
            oc.beginPath();
            oc.moveTo(px, yTop);
            oc.lineTo(px - tw * 0.22, yTop + baseH * 0.16);
            oc.lineTo(px + tw * 0.22, yTop + baseH * 0.16);
            oc.closePath();
            oc.fill();
            oc.fillStyle = '#0F4C3A';
          }
        };
        drawPine(w * 0.12, g.stageH * 0.72, 110);
        drawPine(w * 0.24, g.stageH * 0.55, 86);
        drawPine(w * 0.88, g.stageH * 0.72, 110);
        drawPine(w * 0.76, g.stageH * 0.55, 86);
        drawPlaque(g.stageTop + 16);
        // Fairy lights garland swooping across top
        oc.strokeStyle = 'rgba(255,255,255,0.45)';
        oc.lineWidth = 1.5;
        oc.beginPath();
        oc.moveTo(0, g.stageTop + 26);
        oc.quadraticCurveTo(shrineCx, g.stageTop + 76, w, g.stageTop + 26);
        oc.stroke();
        drawLanternRow(g.stageTop + 64, g.isPortrait ? 6 : 10, 14, 14);
        // Drifted snow bank at bottom
        oc.fillStyle = 'rgba(241, 245, 249, 0.22)';
        oc.beginPath();
        oc.ellipse(w * 0.22, h - g.ribbonH + 8, w * 0.34, 42, 0, Math.PI, Math.PI * 2);
        oc.ellipse(w * 0.78, h - g.ribbonH + 8, w * 0.34, 42, 0, Math.PI, Math.PI * 2);
        oc.fill();
      } else if (motif === 'cyber') {
        // Futuristic synth cityscape silhouettes + perspective laser grid floor
        oc.fillStyle = '#0A0621';
        const bCount = g.isPortrait ? 10 : 18;
        const bw = w / bCount;
        for (let i = 0; i < bCount; i++) {
          const bh = g.stageH * (0.28 + ((i * 29) % 45) / 100);
          oc.fillRect(i * bw, h - g.ribbonH - bh, bw - 3, bh);
          oc.fillStyle = i % 2 === 0 ? 'rgba(34,211,238,0.38)' : 'rgba(232,121,249,0.38)';
          for (let wy = h - g.ribbonH - bh + 12; wy < h - g.ribbonH - 18; wy += 18) {
            oc.fillRect(i * bw + 6, wy, bw - 16, 4);
          }
          oc.fillStyle = '#0A0621';
        }
        // Perspective neon floor grid
        const horizonY = g.stageTop + g.stageH * 0.42;
        oc.strokeStyle = 'rgba(56, 189, 248, 0.34)';
        oc.lineWidth = 1.4;
        for (let i = -8; i <= 8; i++) {
          oc.beginPath();
          oc.moveTo(shrineCx + i * 26, horizonY);
          oc.lineTo(shrineCx + i * (w * 0.14), h - g.ribbonH);
          oc.stroke();
        }
        for (let y = horizonY; y < h - g.ribbonH; y += 22) {
          oc.beginPath();
          oc.moveTo(0, y);
          oc.lineTo(w, y);
          oc.stroke();
        }
        // Holographic target ring behind drum
        oc.strokeStyle = 'rgba(232, 121, 249, 0.45)';
        oc.lineWidth = 2.5;
        oc.beginPath();
        oc.arc(g.drumCx, g.drumCy, g.drumRadius * 1.24, 0, Math.PI * 2);
        oc.stroke();
        drawPlaque(g.stageTop + 14);
      } else if (motif === 'ocean') {
        // Coral silhouettes & glowing caustic shafts + jellyfish lanterns
        for (let i = 0; i < 6; i++) {
          const sx = (i + 0.5) * (w / 6);
          const cg = oc.createLinearGradient(sx - 30, g.stageTop, sx + 45, h - g.ribbonH);
          cg.addColorStop(0, 'rgba(153, 246, 228, 0.24)');
          cg.addColorStop(1, 'rgba(56, 189, 248, 0)');
          oc.fillStyle = cg;
          oc.beginPath();
          oc.moveTo(sx - 24, g.stageTop);
          oc.lineTo(sx + 24, g.stageTop);
          oc.lineTo(sx + 76, h - g.ribbonH);
          oc.lineTo(sx - 20, h - g.ribbonH);
          oc.closePath();
          oc.fill();
        }
        // Jellyfish lanterns
        const jfCount = g.isPortrait ? 4 : 6;
        for (let i = 0; i < jfCount; i++) {
          const jx = (w / (jfCount + 1)) * (i + 1);
          const jy = g.stageTop + 62 + ((i * 29) % 44);
          oc.fillStyle = i % 2 === 0 ? 'rgba(103,232,249,0.42)' : 'rgba(240,171,252,0.42)';
          oc.beginPath();
          oc.arc(jx, jy, 18, Math.PI, Math.PI * 2);
          oc.fill();
          oc.strokeStyle = 'rgba(204,251,241,0.5)';
          oc.lineWidth = 1.4;
          for (let t = -2; t <= 2; t++) {
            oc.beginPath();
            oc.moveTo(jx + t * 6, jy);
            oc.quadraticCurveTo(jx + t * 8 + 4, jy + 14, jx + t * 6 - 3, jy + 28);
            oc.stroke();
          }
        }
        drawPlaque(g.stageTop + 14);
        // Bottom sea coral clusters
        oc.fillStyle = 'rgba(15, 118, 110, 0.55)';
        for (const side of [-1, 1] as const) {
          const bx = side === -1 ? 48 : w - 48;
          for (let k = -2; k <= 2; k++) {
            oc.beginPath();
            oc.ellipse(bx + k * 24, h - g.ribbonH - 12, 16, 46 + Math.abs(k) * 12, k * 0.16, 0, Math.PI * 2);
            oc.fill();
          }
        }
      } else if (motif === 'pixel') {
        // 8-bit castle towers + floating question-coin blocks
        const drawTower = (tx: number) => {
          const tw = 64;
          const th = g.stageH * 0.62;
          oc.fillStyle = '#312E81';
          oc.fillRect(tx - tw / 2, h - g.ribbonH - th, tw, th);
          // Battlements
          for (let b = 0; b < 3; b++) {
            oc.fillRect(tx - tw / 2 + b * 24, h - g.ribbonH - th - 14, 16, 14);
          }
          // Glowing pixel window
          oc.fillStyle = '#FACC15';
          oc.fillRect(tx - 8, h - g.ribbonH - th + 28, 16, 20);
        };
        drawTower(w * 0.13);
        drawTower(w * 0.87);
        // Floating golden coin blocks
        const blocks = [0.28, 0.4, 0.6, 0.72];
        for (const bxPct of blocks) {
          const bx = w * bxPct - 14;
          const by = g.stageTop + 56;
          oc.fillStyle = '#F59E0B';
          oc.fillRect(bx, by, 28, 28);
          oc.strokeStyle = '#FFFFFF';
          oc.lineWidth = 2;
          oc.strokeRect(bx + 1, by + 1, 26, 26);
          oc.fillStyle = '#FFFBEB';
          oc.font = '900 16px monospace';
          oc.textAlign = 'center';
          oc.textBaseline = 'middle';
          oc.fillText('?', bx + 14, by + 15);
        }
        drawPlaque(g.stageTop + 14);
      } else if (motif === 'bamboo') {
        // Kyoto tall bamboo forest stalks flanking stage + central warm shoji window
        oc.fillStyle = 'rgba(254, 243, 199, 0.12)';
        const shw = Math.min(w * 0.42, 260);
        oc.fillRect(shrineCx - shw / 2, g.stageTop + 18, shw, g.stageH - 36);
        oc.strokeStyle = 'rgba(13, 38, 26, 0.65)';
        oc.lineWidth = 3;
        for (let sx = shrineCx - shw / 2; sx <= shrineCx + shw / 2; sx += 44) {
          oc.beginPath();
          oc.moveTo(sx, g.stageTop + 18);
          oc.lineTo(sx, h - g.ribbonH - 18);
          oc.stroke();
        }
        for (const side of [-1, 1] as const) {
          for (let i = 0; i < 6; i++) {
            const bx = side === -1 ? 18 + i * 28 : w - 18 - i * 28;
            oc.fillStyle = i % 2 === 0 ? '#14532D' : '#166534';
            oc.fillRect(bx - 6, g.stageTop, 12, g.stageH);
            oc.fillStyle = '#A3E635';
            for (let ny = g.stageTop + 32; ny < h - g.ribbonH; ny += 52) {
              oc.fillRect(bx - 8, ny, 16, 3);
            }
          }
        }
        drawPlaque(g.stageTop + 16);
        drawLanternRow(g.stageTop + 68, g.isPortrait ? 4 : 6, 15, 22);
      } else if (motif === 'gothic') {
        // Stained glass rose window centered behind drum!
        const roseR = Math.min(w * 0.34, g.stageH * 0.68, 175);
        oc.save();
        oc.translate(shrineCx, g.stageTop + g.stageH * 0.45);
        oc.fillStyle = 'rgba(168, 85, 247, 0.2)';
        oc.beginPath();
        oc.arc(0, 0, roseR, 0, Math.PI * 2);
        oc.fill();
        oc.strokeStyle = 'rgba(251, 191, 36, 0.5)';
        oc.lineWidth = 3;
        oc.stroke();
        for (let p = 0; p < 12; p++) {
          const ang = (p / 12) * Math.PI * 2;
          oc.fillStyle = p % 2 === 0 ? 'rgba(225, 29, 72, 0.28)' : 'rgba(192, 132, 252, 0.28)';
          oc.beginPath();
          oc.moveTo(0, 0);
          oc.arc(0, 0, roseR * 0.88, ang, ang + Math.PI / 6);
          oc.closePath();
          oc.fill();
          oc.stroke();
        }
        oc.restore();
        // Twin flanking candelabra glows
        for (const side of [-1, 1] as const) {
          const cxL = side === -1 ? w * 0.14 : w * 0.86;
          const cyL = g.stageTop + g.stageH * 0.52;
          oc.fillStyle = '#FBBF24';
          oc.fillRect(cxL - 4, cyL, 8, h - g.ribbonH - cyL);
          const cg = oc.createRadialGradient(cxL, cyL - 8, 2, cxL, cyL - 8, 42);
          cg.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
          cg.addColorStop(1, 'rgba(244, 63, 94, 0)');
          oc.fillStyle = cg;
          oc.beginPath();
          oc.arc(cxL, cyL - 8, 42, 0, Math.PI * 2);
          oc.fill();
        }
        drawPlaque(g.stageTop + 14);
      } else {
        // classic iOS sleek studio equalizer bars
        const bars = g.isPortrait ? 20 : 34;
        const step = w / bars;
        for (let i = 0; i < bars; i++) {
          const bh = g.stageH * (0.14 + Math.abs(Math.sin(i * 0.55)) * 0.44);
          oc.fillStyle = 'rgba(255, 255, 255, 0.05)';
          oc.fillRect(i * step + 4, h - g.ribbonH - bh, Math.max(4, step - 8), bh);
        }
      }

      // Subtle vignette so the realistic drum always pops crisply
      const stageShade = oc.createLinearGradient(0, g.stageTop, 0, h - g.ribbonH);
      stageShade.addColorStop(0, 'rgba(0,0,0,0.34)');
      stageShade.addColorStop(0.5, 'rgba(0,0,0,0.08)');
      stageShade.addColorStop(1, 'rgba(0,0,0,0.34)');
      oc.fillStyle = stageShade;
      oc.fillRect(0, g.stageTop, w, g.stageH);

      // C) Themed bottom pattern ribbon
      const ribY = h - g.ribbonH;
      const tileW = Math.max(24, Math.min(40, w / 16));
      let idx = 0;
      for (let x = 0; x < w + tileW; x += tileW) {
        oc.fillStyle = tt.ribbonColors[idx % tt.ribbonColors.length];
        oc.fillRect(x, ribY, tileW + 1, g.ribbonH);
        oc.fillStyle = 'rgba(255,255,255,0.22)';
        oc.beginPath();
        oc.arc(x + tileW * 0.5, ribY + g.ribbonH * 0.5, g.ribbonH * 0.25, 0, Math.PI * 2);
        oc.fill();
        idx++;
      }
      oc.fillStyle = '#0A0A0C';
      oc.fillRect(0, ribY - 2, w, 2);

      // D) Middle Horizontal Arcade Track
      oc.fillStyle = '#0A0A0C';
      oc.fillRect(0, g.trackTop - 5, w, g.trackHeight + g.tickerH + 10);

      oc.fillStyle = tt.laneBg;
      oc.fillRect(g.leftPanelW, g.trackTop, w - g.leftPanelW, g.trackHeight);

      const tickerGrad = oc.createLinearGradient(0, g.trackBottom, 0, g.laneAreaBottom);
      tickerGrad.addColorStop(0, tt.tickerBgTop);
      tickerGrad.addColorStop(1, tt.tickerBgBottom);
      oc.fillStyle = tickerGrad;
      oc.fillRect(g.leftPanelW, g.trackBottom, w - g.leftPanelW, g.tickerH);

      oc.fillStyle = 'rgba(255,255,255,0.08)';
      oc.fillRect(g.leftPanelW, g.trackTop, w - g.leftPanelW, 2);

      // E) Left Themed Score Panel
      const boxGrad = oc.createLinearGradient(0, g.trackTop, 0, g.laneAreaBottom);
      boxGrad.addColorStop(0, tt.scorePanelTop);
      boxGrad.addColorStop(1, tt.scorePanelBottom);
      oc.fillStyle = boxGrad;
      oc.fillRect(0, g.trackTop, g.leftPanelW - 3, g.laneAreaBottom - g.trackTop);

      oc.save();
      oc.beginPath();
      oc.rect(0, g.trackTop, g.leftPanelW - 3, g.laneAreaBottom - g.trackTop);
      oc.clip();
      oc.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      oc.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        oc.beginPath();
        oc.arc(g.leftPanelW * 0.2, g.laneAreaBottom + 8, 28 + i * 22, 0, Math.PI * 2);
        oc.stroke();
      }
      oc.restore();

      oc.fillStyle = '#0A0A0C';
      oc.fillRect(g.leftPanelW - 3, g.trackTop - 5, 4, g.laneAreaBottom - g.trackTop + 10);

      stageCacheRef.current = { key, canvas: off };
      return off;
    };

    // Cached photorealistic-style handcrafted Taiko drum themed to the active skin (ZERO text labels!)
    const getDrumCache = (drumRadius: number, innerDonRadius: number) => {
      const tt = taikoThemeRef.current;
      const rInt = Math.round(drumRadius);
      const irInt = Math.round(innerDonRadius);
      const key = `${resolvedSkinRef.current.id}:${rInt}:${irInt}`;
      if (drumCacheRef.current && drumCacheRef.current.key === key) {
        return drumCacheRef.current.canvas;
      }
      const pad = 28;
      const size = (rInt + pad) * 2;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const dc = off.getContext('2d');
      if (!dc) return off;
      const cx = size / 2;
      const cy = size / 2;

      // 1. Soft grounded shadow
      const shadowGrad = dc.createRadialGradient(cx, cy + 12, rInt * 0.68, cx, cy + 12, rInt + pad - 4);
      shadowGrad.addColorStop(0, 'rgba(0,0,0,0.7)');
      shadowGrad.addColorStop(0.6, 'rgba(0,0,0,0.34)');
      shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
      dc.fillStyle = shadowGrad;
      dc.beginPath();
      dc.arc(cx, cy + 12, rInt + pad - 4, 0, Math.PI * 2);
      dc.fill();

      // 2. Outer themed lacquered wooden/metal shell bezel
      const shellOuter = rInt + 8;
      const shellGrad = dc.createLinearGradient(cx - shellOuter, cy - shellOuter, cx + shellOuter, cy + shellOuter);
      shellGrad.addColorStop(0, tt.drumShellLight);
      shellGrad.addColorStop(0.45, tt.drumShellMid);
      shellGrad.addColorStop(1, tt.drumShellDark);
      dc.beginPath();
      dc.arc(cx, cy, shellOuter, 0, Math.PI * 2);
      dc.fillStyle = shellGrad;
      dc.fill();
      dc.lineWidth = 2.5;
      dc.strokeStyle = 'rgba(0,0,0,0.75)';
      dc.stroke();

      // Studs (byō / 鋲) — square for 8-bit pixel, round metallic for all others
      const studCount = 24;
      const studR = rInt + 3.5;
      for (let i = 0; i < studCount; i++) {
        const ang = (i / studCount) * Math.PI * 2 - Math.PI / 2;
        const sx = cx + Math.cos(ang) * studR;
        const sy = cy + Math.sin(ang) * studR;
        if (tt.motifKind === 'pixel') {
          dc.fillStyle = tt.studLight;
          dc.fillRect(sx - 2.6, sy - 2.6, 5.2, 5.2);
        } else {
          const sg = dc.createRadialGradient(sx - 0.8, sy - 0.8, 0.3, sx, sy, 3.2);
          sg.addColorStop(0, tt.studLight);
          sg.addColorStop(1, tt.studDark);
          dc.fillStyle = sg;
          dc.beginPath();
          dc.arc(sx, sy, 2.8, 0, Math.PI * 2);
          dc.fill();
        }
      }

      // 3. Outer Ka Rim — themed hoop
      const rimGrad = dc.createRadialGradient(cx - rInt * 0.16, cy - rInt * 0.2, irInt * 0.92, cx, cy, rInt);
      rimGrad.addColorStop(0, tt.drumRimLight);
      rimGrad.addColorStop(0.58, tt.drumRimMid);
      rimGrad.addColorStop(1, tt.drumRimDark);
      dc.beginPath();
      dc.arc(cx, cy, rInt, 0, Math.PI * 2);
      dc.fillStyle = rimGrad;
      dc.fill();

      // Concentric subtle wood-grain / brushed rings
      dc.save();
      dc.beginPath();
      dc.arc(cx, cy, rInt - 2, 0, Math.PI * 2);
      dc.arc(cx, cy, irInt, 0, Math.PI * 2, true);
      dc.clip();
      for (let gRing = irInt + 4; gRing < rInt - 2; gRing += 5.5) {
        dc.beginPath();
        dc.arc(cx + Math.sin(gRing) * 1.1, cy + Math.cos(gRing) * 1.1, gRing, 0, Math.PI * 2);
        dc.strokeStyle = 'rgba(0, 0, 0, 0.11)';
        dc.lineWidth = 1.1;
        dc.stroke();
      }
      const rimSheen = dc.createLinearGradient(cx - rInt, cy - rInt, cx + rInt * 0.6, cy + rInt * 0.6);
      rimSheen.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
      rimSheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
      rimSheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
      dc.fillStyle = rimSheen;
      dc.fillRect(cx - rInt, cy - rInt, rInt * 2, rInt * 2);
      dc.restore();

      // Inner bevel groove
      dc.beginPath();
      dc.arc(cx, cy, irInt + 2.5, 0, Math.PI * 2);
      dc.lineWidth = 5;
      dc.strokeStyle = 'rgba(0, 0, 0, 0.48)';
      dc.stroke();

      // 4. Inner 70% Radius Stretched Drumhead (pure tactile craft, ZERO text!)
      const headGrad = dc.createRadialGradient(
        cx - irInt * 0.22,
        cy - irInt * 0.26,
        irInt * 0.06,
        cx,
        cy,
        irInt
      );
      headGrad.addColorStop(0, tt.drumHeadCenter);
      headGrad.addColorStop(0.65, tt.drumHeadMid);
      headGrad.addColorStop(1, tt.drumHeadEdge);
      dc.beginPath();
      dc.arc(cx, cy, irInt, 0, Math.PI * 2);
      dc.fillStyle = headGrad;
      dc.fill();

      // Subtle parchment leather grain
      dc.save();
      dc.beginPath();
      dc.arc(cx, cy, irInt - 1, 0, Math.PI * 2);
      dc.clip();
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 360; i++) {
        const rr = Math.sqrt(rand()) * irInt;
        const aa = rand() * Math.PI * 2;
        const gx = cx + Math.cos(aa) * rr;
        const gy = cy + Math.sin(aa) * rr;
        dc.fillStyle = rand() > 0.5 ? 'rgba(0, 0, 0, 0.032)' : 'rgba(255, 255, 255, 0.09)';
        dc.beginPath();
        dc.arc(gx, gy, 1 + rand() * 3.2, 0, Math.PI * 2);
        dc.fill();
      }
      // Subtle center sweet-spot ring (no text)
      dc.beginPath();
      dc.arc(cx, cy, irInt * 0.62, 0, Math.PI * 2);
      dc.strokeStyle = 'rgba(0, 0, 0, 0.11)';
      dc.lineWidth = 1.2;
      dc.stroke();

      // Faint translucent vertical seam hint (L/R Don feel without text)
      const seamGrad = dc.createLinearGradient(cx, cy - irInt, cx, cy + irInt);
      seamGrad.addColorStop(0, 'rgba(0,0,0,0.03)');
      seamGrad.addColorStop(0.5, 'rgba(0,0,0,0.12)');
      seamGrad.addColorStop(1, 'rgba(0,0,0,0.03)');
      dc.beginPath();
      dc.moveTo(cx, cy - irInt);
      dc.lineTo(cx, cy + irInt);
      dc.strokeStyle = seamGrad;
      dc.lineWidth = 1.5;
      dc.stroke();

      const edgeAO = dc.createRadialGradient(cx, cy, irInt * 0.8, cx, cy, irInt);
      edgeAO.addColorStop(0, 'rgba(0,0,0,0)');
      edgeAO.addColorStop(1, 'rgba(0,0,0,0.22)');
      dc.fillStyle = edgeAO;
      dc.fillRect(cx - irInt, cy - irInt, irInt * 2, irInt * 2);
      dc.restore();

      dc.beginPath();
      dc.arc(cx, cy, irInt, 0, Math.PI * 2);
      dc.lineWidth = 1.8;
      dc.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      dc.stroke();

      drumCacheRef.current = { key, canvas: off };
      return off;
    };

    const flashAlpha = (side: DrumSide, nowPerf: number) => {
      const age = nowPerf - drumFlashRef.current[side];
      if (age < 0 || age >= FLASH_DURATION_MS) return 0;
      return 1 - age / FLASH_DURATION_MS;
    };

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvasRectRef.current.width || canvas.width / dpr;
      const h = canvasRectRef.current.height || canvas.height / dpr;
      if (w <= 0 || h <= 0) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const songMs = getCurrentSongMs();
      const g = getLayout(w, h);

      // End condition
      if (!pausedRef.current && !finishedRef.current && songMs > totalDurMs + 450) {
        finishGame(true);
        return;
      }

      // AutoPlay logic + Miss sweep
      if (!pausedRef.current && !finishedRef.current) {
        if (modsRef.current.autoPlay) {
          for (const n of beatmap.notes) {
            const st = getOrCreateNoteState(n.id);
            if (st.judged) continue;
            if (n.kind === 'drumroll' || n.kind === 'big_drumroll' || n.kind === 'balloon') {
              if (songMs >= n.timeMs && songMs <= n.endTimeMs) {
                if (songMs - lastAutoRollTickRef.current >= 64) {
                  lastAutoRollTickRef.current = songMs;
                  lastAutoAltRef.current = 1 - lastAutoAltRef.current;
                  strikeDrum(lastAutoAltRef.current === 0 ? 'don_l' : 'don_r', true, false);
                }
              }
              continue;
            }
            if (songMs >= n.timeMs) {
              const wantsDon = n.kind === 'don' || n.kind === 'big_don';
              lastAutoAltRef.current = 1 - lastAutoAltRef.current;
              const side: DrumSide = wantsDon
                ? lastAutoAltRef.current === 0
                  ? 'don_l'
                  : 'don_r'
                : lastAutoAltRef.current === 0
                  ? 'kat_l'
                  : 'kat_r';
              strikeDrum(side, true, false);
            }
          }
        } else {
          for (const n of beatmap.notes) {
            if (n.kind === 'drumroll' || n.kind === 'big_drumroll' || n.kind === 'balloon') {
              const st = noteStatesRef.current.get(n.id);
              if (st && !st.judged && songMs > n.endTimeMs + 80) st.judged = true;
              continue;
            }
            const st = getOrCreateNoteState(n.id);
            if (!st.judged && songMs > n.timeMs + badWindow) {
              st.judged = true;
              statsRef.current.miss += 1;
              statsRef.current.combo = 0;
              statsRef.current.soul = Math.max(0, statsRef.current.soul - 3.5);
              judgePopupRef.current = {
                label: '不可',
                sub: '',
                color: '#FB7185',
                createdAtMs: songMs,
              };
            }
          }
        }
      }

      // 1. Cached Authentic Taiko no Tatsujin Arcade Stage
      const stageCanvas = getStageCache(w, h, g);
      ctx.drawImage(stageCanvas, 0, 0, w, h);

      const klA = flashAlpha('kat_l', now);
      const krA = flashAlpha('kat_r', now);
      const dlA = flashAlpha('don_l', now);
      const drA = flashAlpha('don_r', now);
      const donAlpha = Math.max(dlA, drA);
      const katAlpha = Math.max(klA, krA);

      // 2. Top Band Live Mascot ("小咚"), 1P Nameplate, Outlined Song Title & Segmented Soul Gauge
      const bpm = Math.max(60, Math.min(240, beatmap.bpm || 140));
      const beatPhase = Math.max(0, songMs) / (60000 / bpm);
      const bounce = Math.abs(Math.sin(beatPhase * Math.PI)) * (statsRef.current.soul >= 75 ? 7 : 4);
      const happy = donAlpha > 0.25 || katAlpha > 0.25 || statsRef.current.combo >= 10;

      // Mascot character on left of top crimson band
      const mScale = Math.max(0.54, Math.min(1.05, g.headerH / 128));
      const mx = g.isPortrait ? 42 : Math.max(66, g.leftPanelW * 0.44);
      const my = g.headerH - 22 * mScale - bounce;
      ctx.save();
      ctx.translate(mx, my);
      ctx.scale(mScale, mScale);
      // Little white legs
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(-26, 20, 9, 10, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(26, 20, 9, 10, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Teal / themed drum body cylinder
      const ttLive = taikoThemeRef.current;
      ctx.fillStyle = ttLive.katColor;
      ctx.beginPath();
      ctx.roundRect(-52, -48, 86, 66, 28);
      ctx.fill();
      ctx.stroke();
      // Cream rim ring
      ctx.fillStyle = '#F7F1E1';
      ctx.beginPath();
      ctx.ellipse(14, -15, 34, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Plump themed smiling face
      ctx.fillStyle = ttLive.donColor;
      ctx.beginPath();
      ctx.arc(14, -15, 25, 0, Math.PI * 2);
      ctx.fill();
      // Eyes
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.arc(4, -20, 4.2, 0, Math.PI * 2);
      ctx.arc(24, -20, 4.2, 0, Math.PI * 2);
      ctx.fill();
      // Mouth (ω or cheerful open mouth on hit/combo!)
      if (happy) {
        ctx.fillStyle = '#7F1D1D';
        ctx.beginPath();
        ctx.arc(14, -9, 8.5, 0, Math.PI, false);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(9.5, -10, 4.5, 0.08 * Math.PI, 0.95 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(18.5, -10, 4.5, 0.05 * Math.PI, 0.92 * Math.PI);
        ctx.stroke();
      }
      ctx.restore();

      // 1P Nameplate pill beside mascot
      const plateX = mx + 52 * mScale;
      const plateY = g.isPortrait ? 12 : Math.max(14, g.headerH * 0.14);
      const plateW = Math.min(g.isPortrait ? 112 : 164, w * 0.28);
      if (plateX + plateW < w - 110) {
        ctx.save();
        ctx.fillStyle = '#E8442C';
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(plateX, plateY, plateW, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F3F4F6';
        ctx.beginPath();
        ctx.roundRect(plateX + 8, plateY + 12, plateW - 12, 18, 9);
        ctx.fill();
        ctx.stroke();
        // 1P circle
        ctx.fillStyle = '#E8442C';
        ctx.beginPath();
        ctx.arc(plateX + 14, plateY + 15, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 11px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('1P', plateX + 14, plateY + 15.5);
        ctx.fillStyle = '#1F2937';
        ctx.font = '800 11px "Outfit", sans-serif';
        ctx.fillText('小咚', plateX + plateW * 0.56, plateY + 21.5);
        ctx.restore();
      }

      // Bold arcade outlined Song Title top-right (leaves clear space for floating pause/fullscreen buttons)
      ctx.save();
      const titleFontPx = g.isPortrait ? 16 : Math.max(18, Math.min(28, g.headerH * 0.24));
      ctx.font = `900 ${titleFontPx}px "Outfit", sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      const rightReserve = 104;
      const maxTitleW = Math.max(96, w - rightReserve - Math.max(plateX + (plateW || 0) + 12, mx + 60));
      let displayTitle = beatmap.title;
      while (displayTitle.length > 4 && ctx.measureText(displayTitle).width > maxTitleW) {
        displayTitle = `${displayTitle.slice(0, -2)}…`;
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0A0A0C';
      ctx.lineWidth = 6;
      ctx.strokeText(displayTitle, w - rightReserve, g.isPortrait ? 14 : 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(displayTitle, w - rightReserve, g.isPortrait ? 14 : 18);
      ctx.restore();

      // Segmented Soul Gauge (魂量表) directly above the right side of the lane!
      const gaugeH = g.isCompactLand ? 16 : g.isPortrait ? 16 : 22;
      const gaugeTop = g.trackTop - gaugeH - 6;
      const gaugeRightPad = 36;
      const gaugeLeft = Math.max(g.leftPanelW + 4, w - (g.isPortrait ? w * 0.72 : Math.min(w * 0.62, 540)));
      const gaugeW = Math.max(120, w - gaugeRightPad - gaugeLeft);
      const soulPct = Math.max(0, Math.min(100, statsRef.current.soul));
      const clearX = gaugeLeft + gaugeW * 0.75;
      const isClearGlow = soulPct >= 75;

      // Dark gauge recess
      ctx.save();
      ctx.fillStyle = '#0A0A0C';
      ctx.beginPath();
      ctx.roundRect(gaugeLeft - 3, gaugeTop - 3, gaugeW + 34, gaugeH + 6, 6);
      ctx.fill();

      // Segmented bars
      const segCount = 40;
      const segGap = 1.5;
      const segW = (gaugeW - segGap * (segCount - 1)) / segCount;
      const filledCount = Math.round((soulPct / 100) * segCount);
      for (let i = 0; i < segCount; i++) {
        const sx = gaugeLeft + i * (segW + segGap);
        const pastClear = i >= 30;
        const isFilled = i < filledCount;
        const sy = pastClear ? gaugeTop - 2 : gaugeTop + 2;
        const sh = pastClear ? gaugeH + 2 : gaugeH - 2;
        if (isFilled) {
          ctx.fillStyle = pastClear
            ? isClearGlow && Math.sin(now * 0.015) > 0
              ? '#FEF08A'
              : '#FACC15'
            : '#EF4444';
        } else {
          ctx.fillStyle = pastClear ? 'rgba(161, 118, 12, 0.55)' : 'rgba(105, 16, 16, 0.68)';
        }
        ctx.fillRect(sx, sy, segW, sh);
      }

      // Clear marker tab ("通關")
      ctx.fillStyle = '#F3F4F6';
      ctx.beginPath();
      ctx.roundRect(clearX - 18, gaugeTop - 13, 36, 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#111111';
      ctx.font = '900 8.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('通關', clearX, gaugeTop - 7);

      // Bold 魂 emblem at right end
      ctx.fillStyle = isClearGlow ? '#FEF08A' : '#A1A1AA';
      ctx.font = `900 ${Math.round(gaugeH * 0.92)}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('魂', gaugeLeft + gaugeW + 15, gaugeTop + gaugeH * 0.52);
      ctx.restore();

      // 3. Full-screen flanking Ka zone glow (matches active skin accent!)
      if (klA > 0) {
        const lGrad = ctx.createLinearGradient(0, 0, g.drumCx, 0);
        lGrad.addColorStop(0, `rgba(${ttLive.katFlashRgb}, ${0.42 * klA})`);
        lGrad.addColorStop(1, `rgba(${ttLive.katFlashRgb}, ${0.04 * klA})`);
        ctx.fillStyle = lGrad;
        ctx.fillRect(0, g.stageTop, g.drumCx, h - g.stageTop);
      }
      if (krA > 0) {
        const rGrad = ctx.createLinearGradient(w, 0, g.drumCx, 0);
        rGrad.addColorStop(0, `rgba(${ttLive.katFlashRgb}, ${0.42 * krA})`);
        rGrad.addColorStop(1, `rgba(${ttLive.katFlashRgb}, ${0.04 * krA})`);
        ctx.fillStyle = rGrad;
        ctx.fillRect(g.drumCx, g.stageTop, w - g.drumCx, h - g.stageTop);
      }

      // 4. Realistic Handcrafted Taiko Drum (ZERO text labels!)
      const drumRecoil = 1 - Math.max(donAlpha, katAlpha) * 0.015;
      const drumTex = getDrumCache(g.drumRadius, g.innerDonRadius);
      ctx.save();
      ctx.translate(g.drumCx, g.drumCy);
      ctx.scale(drumRecoil, drumRecoil);
      ctx.drawImage(drumTex, -drumTex.width / 2, -drumTex.height / 2);

      // Instant 1-frame Outer Ka Rim Flash
      if (klA > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, g.drumRadius, Math.PI * 0.5, Math.PI * 1.5);
        ctx.arc(0, 0, g.innerDonRadius, Math.PI * 1.5, Math.PI * 0.5, true);
        ctx.closePath();
        ctx.fillStyle = `rgba(${ttLive.katFlashRgb}, ${0.72 * klA})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, g.drumRadius - 2, Math.PI * 0.52, Math.PI * 1.48);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * klA})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      if (krA > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, g.drumRadius, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.arc(0, 0, g.innerDonRadius, Math.PI * 0.5, -Math.PI * 0.5, true);
        ctx.closePath();
        ctx.fillStyle = `rgba(${ttLive.katFlashRgb}, ${0.72 * krA})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, g.drumRadius - 2, -Math.PI * 0.48, Math.PI * 0.48);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * krA})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      // Instant 1-frame Inner Don Flash
      if (dlA > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, g.innerDonRadius - 1, Math.PI * 0.5, Math.PI * 1.5);
        ctx.closePath();
        ctx.clip();
        const dlGrad = ctx.createRadialGradient(-g.innerDonRadius * 0.35, 0, 6, -g.innerDonRadius * 0.35, 0, g.innerDonRadius);
        dlGrad.addColorStop(0, `rgba(255, 245, 200, ${0.74 * dlA})`);
        dlGrad.addColorStop(0.55, `rgba(${ttLive.donFlashRgb}, ${0.65 * dlA})`);
        dlGrad.addColorStop(1, `rgba(${ttLive.donFlashRgb}, ${0.22 * dlA})`);
        ctx.fillStyle = dlGrad;
        ctx.fillRect(-g.innerDonRadius, -g.innerDonRadius, g.innerDonRadius, g.innerDonRadius * 2);
        const ripR = g.innerDonRadius * (0.28 + (1 - dlA) * 0.62);
        ctx.beginPath();
        ctx.arc(-g.innerDonRadius * 0.4, 0, ripR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 251, 235, ${0.85 * dlA})`;
        ctx.lineWidth = 3 * dlA;
        ctx.stroke();
        ctx.restore();
      }
      if (drA > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, g.innerDonRadius - 1, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.closePath();
        ctx.clip();
        const drGrad = ctx.createRadialGradient(g.innerDonRadius * 0.35, 0, 6, g.innerDonRadius * 0.35, 0, g.innerDonRadius);
        drGrad.addColorStop(0, `rgba(255, 245, 200, ${0.74 * drA})`);
        drGrad.addColorStop(0.55, `rgba(${ttLive.donFlashRgb}, ${0.65 * drA})`);
        drGrad.addColorStop(1, `rgba(${ttLive.donFlashRgb}, ${0.22 * drA})`);
        ctx.fillStyle = drGrad;
        ctx.fillRect(0, -g.innerDonRadius, g.innerDonRadius, g.innerDonRadius * 2);
        const ripR = g.innerDonRadius * (0.28 + (1 - drA) * 0.62);
        ctx.beginPath();
        ctx.arc(g.innerDonRadius * 0.4, 0, ripR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 251, 235, ${0.85 * drA})`;
        ctx.lineWidth = 3 * drA;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 5. Measure Barlines (clipped cleanly to right note lane)
      ctx.save();
      ctx.beginPath();
      ctx.rect(g.leftPanelW, g.trackTop, w - g.leftPanelW, g.trackHeight + g.tickerH);
      ctx.clip();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.8;
      const baseScrollSpeed = g.pxPerMs * (0.75 + modsRef.current.speedMultiplier * 0.25);
      for (const barMs of barlinesRef.current) {
        const dt = barMs - songMs;
        const bx = g.receptorX + dt * baseScrollSpeed;
        if (bx < g.leftPanelW - 10 || bx > w + 20) continue;
        ctx.beginPath();
        ctx.moveTo(bx, g.trackTop);
        ctx.lineTo(bx, g.trackBottom);
        ctx.stroke();
      }

      // 6. Concentric Arcade Hit Receptor (matches reference screenshot!)
      ctx.beginPath();
      ctx.moveTo(g.receptorX, g.trackTop);
      ctx.lineTo(g.receptorX, g.trackBottom);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(g.receptorX, g.trackCenterY, g.noteBaseRadius * 1.48, 0, Math.PI * 2);
      ctx.fillStyle = katAlpha > 0 ? `rgba(96, 201, 212, ${0.22 + katAlpha * 0.45})` : 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = katAlpha > 0 ? `rgba(186, 230, 253, ${0.7 + katAlpha * 0.3})` : 'rgba(255,255,255,0.22)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(g.receptorX, g.trackCenterY, g.noteBaseRadius * 1.08, 0, Math.PI * 2);
      ctx.fillStyle = donAlpha > 0 ? `rgba(240, 70, 45, ${0.28 + donAlpha * 0.5})` : 'rgba(0,0,0,0.18)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = donAlpha > 0 ? `rgba(254, 240, 138, ${0.8 + donAlpha * 0.2})` : 'rgba(255,255,255,0.46)';
      ctx.stroke();

      // 7. Shockwave Hit Rings behind notes
      ringsRef.current = ringsRef.current.filter((fx) => songMs - fx.createdAtMs < 240);
      for (const fx of ringsRef.current) {
        const age = (songMs - fx.createdAtMs) / 240;
        const r = g.noteBaseRadius * ((fx.big ? 1.55 : 1.15) + age * 1.45);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age);
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = (fx.big ? 8 : 5) * (1 - age);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Render Cute Faced Notes right-to-left + Phonetic Ticker Labels (咚 / 咔) beneath the lane
      for (let i = beatmap.notes.length - 1; i >= 0; i--) {
        const n = beatmap.notes[i];
        const st = noteStatesRef.current.get(n.id);
        if (st?.judged && n.kind !== 'drumroll' && n.kind !== 'big_drumroll') continue;

        const scrollSpeed = baseScrollSpeed * (n.svMultiplier || 1);
        const startX = g.receptorX + (n.timeMs - songMs) * scrollSpeed;
        const endX = g.receptorX + (n.endTimeMs - songMs) * scrollSpeed;

        if (startX > w + g.noteBaseRadius * 2.5) continue;
        if (endX < g.leftPanelW - g.noteBaseRadius * 3) continue;

        if (n.kind === 'drumroll' || n.kind === 'big_drumroll') {
          const isBig = n.kind === 'big_drumroll';
          const rr = g.noteBaseRadius * (isBig ? 1.24 : 0.96);
          const x0 = startX;
          const x1 = Math.max(x0 + 10, endX);
          ctx.fillStyle = '#F59E0B';
          ctx.strokeStyle = '#111111';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(x0 - rr, g.trackCenterY - rr, x1 - x0 + rr * 2, rr * 2, rr);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = 'rgba(254, 240, 138, 0.52)';
          ctx.beginPath();
          ctx.roundRect(
            x0 - rr * 0.6,
            g.trackCenterY - rr * 0.65,
            x1 - x0 + rr * 1.2,
            rr * 0.45,
            rr * 0.2
          );
          ctx.fill();

          drawNoteFace(x0, g.trackCenterY, rr, '#FBBF24', 'rgba(255,255,255,0.55)', isBig);
        } else if (n.kind === 'balloon') {
          if (st?.judged) continue;
          const drawX =
            songMs >= n.timeMs && songMs <= n.endTimeMs ? g.receptorX : Math.max(g.receptorX, startX);
          const pulse = songMs >= n.timeMs ? 1 + Math.sin(now * 0.024) * 0.08 : 1;
          const br = g.noteBaseRadius * 1.15 * pulse;
          const req = n.hitsRequired || 10;
          const rem = Math.max(0, req - (st?.rollHits || 0));

          ctx.strokeStyle = '#FDE68A';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(drawX + br, g.trackCenterY);
          ctx.lineTo(drawX + br + 20, g.trackCenterY);
          ctx.stroke();

          ctx.beginPath();
          ctx.ellipse(drawX + br + 36, g.trackCenterY, br * 0.85, br * 0.72, 0, 0, Math.PI * 2);
          ctx.fillStyle = '#F97316';
          ctx.fill();
          ctx.strokeStyle = '#FFFBEB';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          drawNoteFace(drawX, g.trackCenterY, br, '#FB923C', 'rgba(255,255,255,0.5)', true);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = `900 ${Math.round(br * 0.72)}px "Outfit", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = '#111111';
          ctx.lineWidth = 3;
          ctx.strokeText(String(rem), drawX + br + 36, g.trackCenterY + 1);
          ctx.fillText(String(rem), drawX + br + 36, g.trackCenterY + 1);
        } else {
          const isDon = n.kind === 'don' || n.kind === 'big_don';
          const isBig = n.kind === 'big_don' || n.kind === 'big_kat';
          const r = g.noteBaseRadius * (isBig ? 1.32 : 0.96);
          drawNoteFace(
            startX,
            g.trackCenterY,
            r,
            isDon ? ttLive.donColor : ttLive.katColor,
            isDon ? ttLive.donHighlight : ttLive.katHighlight,
            isBig,
            isDon ? customImgsRef.current.don : customImgsRef.current.kat
          );

          // Authentic scrolling phonetic label in light-gray ticker strip below the note
          if (startX > g.leftPanelW + 10 && startX < w - 10) {
            ctx.save();
            ctx.font = `900 ${Math.max(10, Math.round(g.tickerH * 0.62))}px "Outfit", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const tickText = isBig ? (isDon ? '大咚' : '大咔') : isDon ? '咚' : '咔';
            ctx.strokeStyle = '#111111';
            ctx.lineWidth = 3;
            ctx.strokeText(tickText, startX, g.trackBottom + g.tickerH * 0.54);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(tickText, startX, g.trackBottom + g.tickerH * 0.54);
            ctx.restore();
          }
        }
      }
      ctx.restore();

      // 9. Left Vermilion Score Panel Live Content (Score, Difficulty Icon, Animated Mini 3D Drum)
      ctx.save();
      const s = statsRef.current;
      const boxCx = g.leftPanelW * 0.5;
      // Score number (clean arcade style without leading zeros)
      const scoreStr = String(Math.round(s.score));
      const scoreFontPx = g.isPortrait ? 18 : Math.max(20, Math.min(28, g.trackHeight * 0.24));
      ctx.font = `900 ${scoreFontPx}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 4.5;
      ctx.strokeText(scoreStr, boxCx, g.trackTop + 8);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(scoreStr, boxCx, g.trackTop + 8);

      // Difficulty badge lower-left
      const diffLower = beatmap.version.toLowerCase();
      const diffLabel =
        diffLower.includes('oni') || diffLower.includes('inner') || diffLower.includes('ura') || diffLower.includes('master')
          ? '達人'
          : diffLower.includes('muzukashii') || diffLower.includes('hard') || diffLower.includes('expert')
            ? '困難'
            : diffLower.includes('kantan') || diffLower.includes('easy')
              ? '簡單'
              : '普通';
      const emblemX = g.leftPanelW * (g.isPortrait ? 0.5 : 0.28);
      const emblemY = g.laneAreaBottom - (g.isPortrait ? 30 : 34);
      // Cute green bamboo / gold star emblem matching screenshot
      ctx.fillStyle = diffLabel === '達人' ? '#F43F5E' : diffLabel === '困難' ? '#F59E0B' : '#84CC16';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(emblemX - 9, emblemY - 2, 7, 13, -0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(emblemX + 9, emblemY - 2, 7, 13, 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(emblemX, emblemY - 8, 7, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = `900 ${g.isPortrait ? 11 : 13}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 3.5;
      ctx.strokeText(diffLabel, emblemX, g.laneAreaBottom - 13);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(diffLabel, emblemX, g.laneAreaBottom - 13);

      // Cute miniature 3D wooden Taiko drum icon (landscape right side of score box)
      if (!g.isPortrait) {
        const mdR = Math.min(34, g.leftPanelW * 0.21, g.trackHeight * 0.32);
        const mdX = g.leftPanelW * 0.72;
        const mdY = g.trackTop + g.trackHeight * 0.62;
        const mdScale = 1 + Math.max(donAlpha, katAlpha) * 0.1;
        ctx.save();
        ctx.translate(mdX, mdY);
        ctx.scale(mdScale, mdScale);
        // Wooden side body
        ctx.fillStyle = '#9A3412';
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-mdR, -mdR * 0.2, mdR * 2, mdR * 1.15, mdR * 0.7);
        ctx.fill();
        ctx.stroke();
        // Cream tilted face
        ctx.fillStyle = donAlpha > 0.2 ? '#FCA5A5' : katAlpha > 0.2 ? '#BAE6FD' : '#F8F2E2';
        ctx.beginPath();
        ctx.arc(0, -mdR * 0.16, mdR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(130, 100, 60, 0.45)';
        ctx.beginPath();
        ctx.arc(0, -mdR * 0.16, mdR * 0.78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // Combo popup floating cleanly above receptor when combo >= 2
      if (s.combo >= 2) {
        ctx.save();
        const cx = g.leftPanelW + (g.receptorX - g.leftPanelW) * 0.42;
        const cy = g.trackTop + 14;
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 3.5;
        const cLabel = `${s.combo}`;
        ctx.strokeText(cLabel, cx, cy);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(cLabel, cx, cy);
        ctx.restore();
      }

      // 10. Spark Particles Burst
      particlesRef.current = particlesRef.current.filter((p) => {
        const age = songMs - p.createdAtMs;
        return age >= 0 && age < p.lifeMs;
      });
      for (const p of particlesRef.current) {
        const ageSec = (songMs - p.createdAtMs) / 1000;
        const t = (songMs - p.createdAtMs) / p.lifeMs;
        const px = p.x + p.vx * ageSec;
        const py = p.y + p.vy * ageSec + 180 * ageSec * ageSec;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t * t);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.2, p.size * (1 - t * 0.65)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 11. Parabolic Flying Hit Notes arcing straight to the Left Vermilion Score Box
      flyingRef.current = flyingRef.current.filter((fx) => songMs - fx.createdAtMs < 420);
      for (const fx of flyingRef.current) {
        const t = Math.max(0, Math.min(1, (songMs - fx.createdAtMs) / 420));
        const arcHeight = fx.great ? 95 : 64;
        const x = fx.startX + (fx.targetX - fx.startX) * t;
        const y = fx.startY + (fx.targetY - fx.startY) * t - Math.sin(t * Math.PI) * arcHeight;
        const r = Math.max(7, g.noteBaseRadius * (fx.big ? 0.85 : 0.62) * (1 - t * 0.35));
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(t, 1.8));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = fx.kind === 'don' ? ttLive.donColor : ttLive.katColor;
        ctx.fill();
        ctx.strokeStyle = fx.great ? '#FEF08A' : '#FFFBEB';
        ctx.lineWidth = fx.great ? 3 : 2;
        ctx.stroke();
        ctx.restore();
      }

      // 12. Judgment Text Popup (良 / 可 / 不可)
      const jp = judgePopupRef.current;
      if (jp && songMs - jp.createdAtMs < 380) {
        const age = (songMs - jp.createdAtMs) / 380;
        const scale = 0.88 + 0.28 * Math.exp(-age * 11);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(age, 2));
        ctx.translate(g.receptorX, g.trackTop - 22 - age * 8);
        ctx.scale(scale, scale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(Math.min(34, g.trackHeight * 0.28))}px "Outfit", sans-serif`;
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 5;
        ctx.strokeText(jp.label, 0, 0);
        ctx.fillStyle = jp.color;
        ctx.fillText(jp.label, 0, 0);
        if (jp.sub) {
          ctx.font = '800 11px "Outfit", sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeText(jp.sub, 0, -24);
          ctx.fillStyle = '#FEF3C7';
          ctx.fillText(jp.sub, 0, -24);
        }
        ctx.restore();
      }

      // 13. Direct DOM Progress & Roll Sync
      if (now - lastHudUpdate >= 16) {
        lastHudUpdate = now;
        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${Math.max(
            0,
            Math.min(100, (songMs / totalDurMs) * 100)
          ).toFixed(1)}%`;
        }
        if (rollBannerRef.current) {
          const activeRoll =
            songMs - rollPopupRef.current.lastMs < 480 && rollPopupRef.current.count > 0;
          rollBannerRef.current.style.opacity = activeRoll ? '1' : '0';
          if (activeRoll) {
            rollBannerRef.current.textContent = `連打 ${rollPopupRef.current.count}`;
          }
        }
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [badWindow, beatmap, finishGame, getCurrentSongMs, getLayout, strikeDrum, totalDurMs]);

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
          if (
            isMountedRef.current &&
            ctx.state === 'running' &&
            !pausedRef.current &&
            !finishedRef.current &&
            !audioScheduledRef.current
          ) {
            schedulePlaybackFrom(pauseRawMsRef.current);
            setNeedsAudioUnlock(false);
          }
        })
        .catch(() => {});
    }
  };

  const uiTheme = getSkinUiTheme(getSkinConfig(mods.skinId));

  return (
    <div
      ref={rootRef}
      className="fixed-app-screen z-50 flex flex-col select-none touch-canvas overflow-hidden"
      style={{ backgroundColor: '#140E0B' }}
    >
      {/* Top Progress Strip */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-white/10 z-30 pointer-events-none">
        <div ref={progressBarRef} className="h-full bg-amber-400" style={{ width: '0%' }} />
      </div>

      {/* Minimal Top-Right Controls (blends seamlessly into the crimson arcade header) */}
      <div
        className="absolute top-0 right-0 z-20 flex items-center gap-1.5 hud-safe py-2 pr-2 sm:pr-3 pointer-events-auto"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/35 hover:bg-black/55 border border-white/15 text-white backdrop-blur-md transition-colors"
          title={isFullscreen ? '退出全螢幕' : '全螢幕遊玩'}
          aria-label={isFullscreen ? '退出全螢幕' : '全螢幕遊玩'}
        >
          {isFullscreen ? (
            <Minimize2 className="w-[17px] h-[17px]" />
          ) : (
            <Maximize2 className="w-[17px] h-[17px]" />
          )}
        </button>
        <button
          type="button"
          onClick={togglePause}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/35 hover:bg-black/55 border border-white/15 text-white backdrop-blur-md transition-colors"
          aria-label="暫停遊戲"
        >
          <Pause className="w-[18px] h-[18px]" />
        </button>
      </div>

      {/* Live Drumroll Popup */}
      <div
        ref={rollBannerRef}
        className="pointer-events-none absolute top-[12%] left-1/2 -translate-x-1/2 z-20 px-4 py-1 rounded-full bg-amber-400 text-stone-950 font-display text-lg sm:text-2xl font-black shadow-lg border-2 border-black transition-opacity duration-100"
        style={{ opacity: 0 }}
      >
        連打 0
      </div>

      {fsHint && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2 rounded-xl bg-black/85 border border-white/20 text-xs text-slate-100 shadow-xl text-center pointer-events-none">
          {fsHint}
        </div>
      )}

      {/* Full-Viewport Multi-Touch Taiko Highway & Circular Drum Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleSurfacePointerDown}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={handleSurfacePointerEnd}
        onPointerCancel={handleSurfacePointerEnd}
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-full block touch-none touch-canvas"
      />

      {needsAudioUnlock && !paused && resumeCountdown === null && (
        <div
          onPointerDown={handleUnlockAudio}
          className="absolute inset-0 z-30 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
        >
          <div
            style={{
              backgroundColor: uiTheme.surfaceElevated,
              borderRadius: uiTheme.radiusCard,
            }}
            className="border border-amber-400/70 px-6 py-4 text-center space-y-1.5 shadow-2xl"
          >
            <div className="text-sm font-bold text-white">點擊螢幕啟動音訊同步</div>
            <div className="text-xs text-slate-400">確保音軌與鼓點零誤差同時播放</div>
          </div>
        </div>
      )}

      {resumeCountdown !== null && (
        <div className="absolute inset-0 z-40 bg-black/45 flex flex-col items-center justify-center pointer-events-none select-none">
          <div className="w-28 h-28 rounded-full border-2 border-amber-400 bg-stone-950/90 flex items-center justify-center shadow-2xl">
            <span className="font-display text-6xl font-black tabular-nums text-amber-300">
              {resumeCountdown}
            </span>
          </div>
          <span className="mt-3 text-xs font-semibold tracking-widest text-amber-200">
            準備繼續敲鼓
          </span>
        </div>
      )}

      {paused && !showCalibrator && (
        <div
          className="absolute inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="my-auto w-full max-w-xs max-h-[92dvh] overflow-y-auto bg-[#1D1512] border border-amber-400/25 rounded-2xl p-5 flex flex-col gap-2.5 text-center shrink-0">
            <h3 className="font-display text-xl font-bold text-white">遊戲暫停</h3>
            <p className="text-xs text-amber-100/75 truncate">
              {beatmap.title} · {beatmap.version}
            </p>

            {onUpdateAudioOffset && (
              <div className="mt-1 bg-white/[0.04] border border-white/10 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">音訊同步校正</span>
                  <span className="font-mono-num font-bold text-amber-300">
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
                            : Math.max(-200, Math.min(200, mods.audioOffsetMs + step))
                        )
                      }
                      className="h-8 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono-num font-semibold text-slate-200"
                    >
                      {step === 0 ? '歸零' : step > 0 ? `+${step}` : step}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCalibrator(true)}
                  className="w-full h-9 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  8 拍延遲校準
                </button>
              </div>
            )}

            {onToggleHaptics && (
              <button
                type="button"
                onClick={() => onToggleHaptics(mods.hapticsEnabled === false)}
                className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-semibold text-slate-100 flex items-center justify-between px-3 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-amber-300" />
                  觸控震動回饋 (12ms)
                </span>
                <span
                  className={
                    mods.hapticsEnabled === false ? 'text-slate-400' : 'text-amber-300 font-bold'
                  }
                >
                  {mods.hapticsEnabled === false ? '已關閉' : '已開啟'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={togglePause}
              className="mt-1 h-12 rounded-xl bg-red-500 hover:bg-red-400 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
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
              onClick={() => void toggleFullscreen()}
              className="h-11 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
              {isFullscreen ? '退出全螢幕' : '切換全螢幕'}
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

      {showCalibrator && onUpdateAudioOffset && (
        <OffsetCalibratorModal
          currentOffsetMs={mods.audioOffsetMs}
          onApplyOffset={(ms) => onUpdateAudioOffset(ms)}
          onClose={() => setShowCalibrator(false)}
        />
      )}
    </div>
  );
};
