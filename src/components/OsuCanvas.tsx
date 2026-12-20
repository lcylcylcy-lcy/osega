import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, LogOut, Maximize2, Minimize2 } from 'lucide-react';
import type {
  GameMods,
  OsuHitObject,
  OsuSliderObject,
  ParsedOsuBeatmap,
  PlayResult,
} from '../types/rhythm';
import {
  getApproachPreemptMs,
  getCircleRadiusOsuPx,
  pointOnPolyline,
} from '../utils/osuParser';
import { rhythmAudio } from '../utils/soundFx';
import { useFullscreen } from '../hooks/useFullscreen';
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
  type AmbientParticle,
  type LoadedSkinImages,
} from '../utils/skinCanvasHelpers';

interface OsuCanvasProps {
  beatmap: ParsedOsuBeatmap;
  audioBuffer: AudioBuffer;
  coverUrl: string;
  mods: GameMods;
  onUpdateAudioOffset?: (nextOffsetMs: number) => void;
  onFinish: (result: PlayResult) => void;
  onExit: () => void;
}

interface HitEffect {
  x: number;
  y: number;
  label: '300' | '100' | '50' | 'MISS';
  color: string;
  createdAt: number;
}

interface ObjectState {
  judged: boolean;
  hitTime?: number;
  sliderTracking?: boolean;
  sliderTicksHit?: Set<number>;
  sliderRepeatsHit?: Set<number>;
  spinnerAngle?: number;
  spinnerPrevAngle?: number;
  spinnerProgress?: number;
}

export const OsuCanvas: React.FC<OsuCanvasProps> = ({
  beatmap,
  audioBuffer,
  coverUrl,
  mods,
  onUpdateAudioOffset,
  onFinish,
  onExit,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [fsHint, setFsHint] = useState<string>('');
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
  const orderedHitObjects = React.useMemo(() => {
    const sorted = beatmap.hitObjects
      .slice()
      .sort((a, b) => a.time - b.time || a.id - b.id);
    const out: OsuHitObject[] = [];
    const usedIds = new Set<number>();
    for (const obj of sorted) {
      let isDup = false;
      for (let i = out.length - 1; i >= 0; i--) {
        const prev = out[i];
        if (obj.time - prev.time > 2) break;
        if (prev.type === obj.type && Math.hypot(prev.x - obj.x, prev.y - obj.y) < 4) {
          isDup = true;
          break;
        }
      }
      if (isDup) continue;
      const safeId = usedIds.has(obj.id) ? out.length + 100000 : obj.id;
      usedIds.add(safeId);
      out.push(safeId === obj.id ? obj : { ...obj, id: safeId });
    }
    return out;
  }, [beatmap.hitObjects]);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const pausedRef = useRef(false);
  const resumeCountdownRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const modsRef = useRef(mods);
  modsRef.current = mods;

  // Direct DOM refs for zero-React-rerender 120fps HUD updates
  const scoreTextRef = useRef<HTMLDivElement | null>(null);
  const comboTextRef = useRef<HTMLDivElement | null>(null);
  const accTextRef = useRef<HTMLSpanElement | null>(null);
  const hpBarRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rawAnchorCtxTimeRef = useRef<number>(0);
  const rawAnchorSongMsRef = useRef<number>(-1500);
  const pauseRawMsRef = useRef<number>(-1500);
  const smoothRawMsRef = useRef<number>(-1500);
  const smoothLastNowRef = useRef<number>(0);
  const smoothActiveRef = useRef<boolean>(false);
  const audioScheduledRef = useRef<boolean>(false);
  const finishedRef = useRef<boolean>(false);

  const canvasRectRef = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const bgCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCacheKeyRef = useRef('');

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const layoutRef = useRef({ scale: 1, offsetX: 0, offsetY: 0 });
  const scanCursorRef = useRef(0);

  const statsRef = useRef({
    score: 0,
    combo: 0,
    maxCombo: 0,
    hp: 100,
    c300: 0,
    c100: 0,
    c50: 0,
    miss: 0,
  });
  const objStatesRef = useRef<Map<number, ObjectState>>(new Map());
  const effectsRef = useRef<HitEffect[]>([]);
  const burstsRef = useRef<HitBurst[]>([]);
  const particlesRef = useRef<CanvasParticle[]>([]);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const ambientRef = useRef<AmbientParticle[]>(createAmbientParticles(26));
  const customSkinImgsRef = useRef<LoadedSkinImages>({
    tap: null,
    critical: null,
    flick: null,
    slide: null,
    background: null,
    osuCircle: null,
    osuCursor: null,
    don: null,
    kat: null,
    taikoBg: null,
  });

  const skin = getSkinConfig(mods.skinId);
  const activeColors =
    beatmap.comboColors.length > 0 && mods.skinId === 'sekai-classic'
      ? beatmap.comboColors
      : skin.osu.comboColors;

  useEffect(() => {
    customSkinImgsRef.current = resolveLoadedSkinImages(skin.assets, () => {
      if (!isMountedRef.current) return;
      customSkinImgsRef.current = resolveLoadedSkinImages(skin.assets);
    });
  }, [
    skin.id,
    skin.assets?.osuCircle,
    skin.assets?.osuCursor,
    skin.assets?.background,
  ]);

  useEffect(() => {
    rhythmAudio.soundPack = mods.soundPack;
  }, [mods.soundPack]);

  useEffect(() => {
    if (coverUrl) {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = coverUrl;
      img.onload = () => {
        bgImgRef.current = img;
      };
    }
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

    const speed = modsRef.current.speedMultiplier;

    if (ctx.state !== 'running') {
      setNeedsAudioUnlock(true);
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
            setNeedsAudioUnlock(false);
            schedulePlaybackFrom(pauseRawMsRef.current);
          }
        })
        .catch(() => {});
      return;
    }

    setNeedsAudioUnlock(false);

    if (rawFromMs < 0) {
      const delaySec = Math.max(0.02, -rawFromMs / (1000 * speed));
      const whenCtx = ctx.currentTime + delaySec;
      if (audioBuffer.duration > 0) {
        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        src.playbackRate.value = speed;
        src.connect(rhythmAudio.bgmGain);
        src.start(whenCtx, 0);
        sourceNodeRef.current = src;
      }
      rawAnchorCtxTimeRef.current = whenCtx;
      rawAnchorSongMsRef.current = 0;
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
    const firstObjMs = orderedHitObjects.length > 0 ? orderedHitObjects[0].time : 0;
    const startRawMs = Math.min(0, firstObjMs) - 1500;
    statsRef.current = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      hp: 100,
      c300: 0,
      c100: 0,
      c50: 0,
      miss: 0,
    };
    objStatesRef.current.clear();
    scanCursorRef.current = 0;
    effectsRef.current = [];
    burstsRef.current = [];
    particlesRef.current = [];
    pointersRef.current.clear();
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
    const total = s.c300 + s.c100 + s.c50 + s.miss;
    const acc =
      total > 0
        ? ((s.c300 * 300 + s.c100 * 100 + s.c50 * 50) / (total * 300)) * 100
        : 100;
    let grade: PlayResult['grade'] = 'D';
    if (acc === 100) grade = 'SS';
    else if (acc >= 93 && s.miss === 0) grade = 'S';
    else if (acc >= 85) grade = 'A';
    else if (acc >= 75) grade = 'B';
    else if (acc >= 65) grade = 'C';

    onFinish({
      id: `osu_${Date.now()}`,
      engine: 'osu',
      title: beatmap.title,
      artist: beatmap.artist,
      difficulty: beatmap.version,
      coverUrl,
      score: Math.round(s.score),
      maxCombo: s.maxCombo,
      accuracy: Number(acc.toFixed(2)),
      grade,
      perfect: s.c300,
      great: s.c100,
      good: s.c50,
      bad: 0,
      miss: s.miss,
      cleared,
      autoPlay: mods.autoPlay,
      playedAt: Date.now(),
    });
  };

  const registerTapAt = (osuX: number, osuY: number, currentSongMs: number): boolean => {
    if (mods.autoPlay || pausedRef.current) return true;
    const radius = getCircleRadiusOsuPx(beatmap.cs) * 1.28;
    const hitWindow300 = 80 - 6 * beatmap.od;
    const hitWindow100 = 140 - 8 * beatmap.od;
    const hitWindow50 = 200 - 10 * beatmap.od;

    // Always prioritize the EARLIEST unjudged hit object in time within circle radius
    // so rapid stacked streams never skip an earlier circle to steal a later one.
    let targetObj: OsuHitObject | null = null;
    let bestDt = Infinity;
    let bestDistSq = Infinity;

    for (let i = scanCursorRef.current; i < orderedHitObjects.length; i++) {
      const obj = orderedHitObjects[i];
      const state = objStatesRef.current.get(obj.id);
      if (state?.judged || state?.hitTime !== undefined) continue;
      if (obj.type === 'spinner') continue;

      if (obj.time - currentSongMs > hitWindow50) break;
      const dt = Math.abs(currentSongMs - obj.time);
      const d2 = distSq(osuX, osuY, obj.x, obj.y);

      if (dt <= hitWindow50 && d2 <= radius * radius) {
        if (!targetObj) {
          targetObj = obj;
          bestDt = dt;
          bestDistSq = d2;
        } else if (obj.time - targetObj.time <= 4) {
          // Near-simultaneous objects: pick closer circle center
          if (d2 < bestDistSq) {
            targetObj = obj;
            bestDt = dt;
            bestDistSq = d2;
          }
        } else {
          break;
        }
      }
    }

    if (!targetObj) return false;
    const obj = targetObj;
    const dt = bestDt;
    const objColor = activeColors[obj.comboColorIndex % activeColors.length];

    if (obj.type === 'circle') {
      let label: HitEffect['label'] = 'MISS';
      let color = '#F43F5E';
      let pts = 0;
      if (dt <= hitWindow300) {
        label = '300';
        color = '#38BDF8';
        pts = 300;
        statsRef.current.c300++;
      } else if (dt <= hitWindow100) {
        label = '100';
        color = '#34D399';
        pts = 100;
        statsRef.current.c100++;
      } else if (dt <= hitWindow50) {
        label = '50';
        color = '#FACC15';
        pts = 50;
        statsRef.current.c50++;
      } else {
        statsRef.current.miss++;
      }

      objStatesRef.current.set(obj.id, { judged: true, hitTime: currentSongMs });
      if (pts > 0) {
        statsRef.current.combo++;
        statsRef.current.maxCombo = Math.max(
          statsRef.current.maxCombo,
          statsRef.current.combo
        );
        statsRef.current.score += pts * (1 + statsRef.current.combo / 25);
        statsRef.current.hp = Math.min(100, statsRef.current.hp + 3.5);
        rhythmAudio.playOsuHit(obj.hitSound);
        spawnHitEffect(
          mods.hitEffectId,
          burstsRef.current,
          particlesRef.current,
          obj.x,
          obj.y,
          objColor,
          pts === 300,
          currentSongMs,
          radius * 1.6
        );
      } else {
        statsRef.current.combo = 0;
        statsRef.current.hp = Math.max(0, statsRef.current.hp - 12);
        rhythmAudio.playMiss();
      }

      effectsRef.current.push({
        x: obj.x,
        y: obj.y,
        label,
        color,
        createdAt: currentSongMs,
      });
    } else if (obj.type === 'slider') {
      objStatesRef.current.set(obj.id, {
        judged: false,
        hitTime: currentSongMs,
        sliderTracking: true,
        sliderTicksHit: new Set(),
        sliderRepeatsHit: new Set(),
      });
      statsRef.current.combo++;
      statsRef.current.maxCombo = Math.max(
        statsRef.current.maxCombo,
        statsRef.current.combo
      );
      statsRef.current.score += 30 * (1 + statsRef.current.combo / 25);
      rhythmAudio.playOsuHit(obj.hitSound);
      spawnHitEffect(
        mods.hitEffectId,
        burstsRef.current,
        particlesRef.current,
        obj.x,
        obj.y,
        objColor,
        false,
        currentSongMs,
        radius * 1.4
      );
    }
    return true;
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
    let prevNow = performance.now();

    const { preempt, fadeIn } = getApproachPreemptMs(beatmap.ar);
    const radius = getCircleRadiusOsuPx(beatmap.cs);
    const hitWindow50 = 200 - 10 * beatmap.od;

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const rawDt = Math.max(0, Math.min(50, now - prevNow));
      prevNow = now;
      const frameScale = rawDt / 16.6667;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx2d =
        canvas.getContext('2d', { alpha: false, desynchronized: true }) ||
        canvas.getContext('2d', { alpha: false });
      if (!ctx2d) return;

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
      }

      const w = canvas.width;
      const h = canvas.height;

      const padX = w * 0.08;
      const padTop = h * 0.14;
      const padBottom = h * 0.08;
      const availW = Math.max(100, w - padX * 2);
      const availH = Math.max(100, h - padTop - padBottom);
      const scale = Math.min(availW / 512, availH / 384);
      const offsetX = (w - 512 * scale) / 2;
      const offsetY = padTop + (availH - 384 * scale) / 2;
      layoutRef.current = { scale, offsetX, offsetY };

      const activeMods = modsRef.current;
      const audioCtx = rhythmAudio.ensureContext();
      if (!pausedRef.current && !audioScheduledRef.current && audioCtx.state === 'running') {
        schedulePlaybackFrom(pauseRawMsRef.current);
      }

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

      const totalDur = Math.max(beatmap.durationMs, audioBuffer.duration * 1000);
      if (songMs > totalDur && !finishedRef.current) {
        finishGame(true);
        return;
      }
      if (!activeMods.noFail && !activeMods.autoPlay && statsRef.current.hp <= 0 && !finishedRef.current) {
        finishGame(false);
        return;
      }

      // Advance scan cursor past finished objects
      while (
        scanCursorRef.current < orderedHitObjects.length &&
        (objStatesRef.current.get(orderedHitObjects[scanCursorRef.current].id)?.judged ||
          orderedHitObjects[scanCursorRef.current].endTime + 300 < songMs)
      ) {
        scanCursorRef.current++;
      }

      if (!pausedRef.current) {
        if (!activeMods.autoPlay) {
          statsRef.current.hp = Math.max(0, statsRef.current.hp - 0.018 * frameScale);
        }

        for (let i = scanCursorRef.current; i < orderedHitObjects.length; i++) {
          const obj = orderedHitObjects[i];
          if (obj.time - preempt > songMs) break;
          let state = objStatesRef.current.get(obj.id);
          if (state?.judged) continue;
          const objColor = activeColors[obj.comboColorIndex % activeColors.length];

          if (activeMods.autoPlay) {
            if (obj.type === 'circle' && songMs >= obj.time) {
              objStatesRef.current.set(obj.id, { judged: true, hitTime: obj.time });
              statsRef.current.c300++;
              statsRef.current.combo++;
              statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, statsRef.current.combo);
              statsRef.current.score += 300 * (1 + statsRef.current.combo / 25);
              rhythmAudio.playOsuHit(obj.hitSound);
              spawnHitEffect(
                mods.hitEffectId,
                burstsRef.current,
                particlesRef.current,
                obj.x,
                obj.y,
                objColor,
                true,
                songMs,
                radius * 1.6
              );
              effectsRef.current.push({
                x: obj.x,
                y: obj.y,
                label: '300',
                color: '#38BDF8',
                createdAt: songMs,
              });
              continue;
            }
            if (obj.type === 'slider' && songMs >= obj.time) {
              if (!state) {
                state = {
                  judged: false,
                  hitTime: obj.time,
                  sliderTracking: true,
                  sliderTicksHit: new Set(),
                  sliderRepeatsHit: new Set(),
                };
                objStatesRef.current.set(obj.id, state);
                statsRef.current.combo++;
                statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, statsRef.current.combo);
                rhythmAudio.playOsuHit(obj.hitSound);
                spawnHitEffect(
                  mods.hitEffectId,
                  burstsRef.current,
                  particlesRef.current,
                  obj.x,
                  obj.y,
                  objColor,
                  false,
                  songMs,
                  radius * 1.4
                );
              }
              obj.ticks.forEach((tk, idx) => {
                if (songMs >= tk.time && !state!.sliderTicksHit?.has(idx)) {
                  state!.sliderTicksHit?.add(idx);
                  statsRef.current.combo++;
                  statsRef.current.score += 10 * (1 + statsRef.current.combo / 25);
                  rhythmAudio.playTick();
                }
              });
              if (songMs >= obj.endTime) {
                state.judged = true;
                statsRef.current.c300++;
                statsRef.current.combo++;
                statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, statsRef.current.combo);
                statsRef.current.score += 300 * (1 + statsRef.current.combo / 25);
                const endPos = getSliderBallPos(obj, obj.endTime);
                rhythmAudio.playOsuHit(obj.hitSound);
                spawnHitEffect(
                  mods.hitEffectId,
                  burstsRef.current,
                  particlesRef.current,
                  endPos.x,
                  endPos.y,
                  objColor,
                  true,
                  songMs,
                  radius * 1.6
                );
                effectsRef.current.push({
                  x: endPos.x,
                  y: endPos.y,
                  label: '300',
                  color: '#38BDF8',
                  createdAt: songMs,
                });
              }
              continue;
            }
            if (obj.type === 'spinner' && songMs >= obj.time) {
              if (!state) {
                state = { judged: false, spinnerProgress: 0, spinnerAngle: 0 };
                objStatesRef.current.set(obj.id, state);
              }
              state.spinnerProgress = Math.min(
                1,
                (songMs - obj.time) / Math.max(300, obj.endTime - obj.time)
              );
              state.spinnerAngle = (state.spinnerAngle || 0) + 0.35 * frameScale;
              if (songMs >= obj.endTime) {
                state.judged = true;
                statsRef.current.c300++;
                statsRef.current.combo++;
                statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, statsRef.current.combo);
                statsRef.current.score += 300 * (1 + statsRef.current.combo / 25);
                rhythmAudio.playOsuHit(obj.hitSound);
                effectsRef.current.push({
                  x: 256,
                  y: 192,
                  label: '300',
                  color: '#38BDF8',
                  createdAt: songMs,
                });
              }
              continue;
            }
          } else {
            if (obj.type === 'circle' && songMs > obj.time + hitWindow50) {
              objStatesRef.current.set(obj.id, { judged: true });
              statsRef.current.miss++;
              statsRef.current.combo = 0;
              statsRef.current.hp = Math.max(0, statsRef.current.hp - 12);
              rhythmAudio.playMiss();
              effectsRef.current.push({
                x: obj.x,
                y: obj.y,
                label: 'MISS',
                color: '#F43F5E',
                createdAt: songMs,
              });
            } else if (obj.type === 'slider') {
              if (!state && songMs > obj.time + hitWindow50) {
                state = {
                  judged: false,
                  sliderTracking: false,
                  sliderTicksHit: new Set(),
                  sliderRepeatsHit: new Set(),
                };
                objStatesRef.current.set(obj.id, state);
                statsRef.current.combo = 0;
              }
              if (state && songMs >= obj.time && songMs <= obj.endTime) {
                const ball = getSliderBallPos(obj, songMs);
                const followRadius = radius * 2.4;
                let pointerInside = false;
                for (const pt of pointersRef.current.values()) {
                  if (distSq(pt.x, pt.y, ball.x, ball.y) <= followRadius * followRadius) {
                    pointerInside = true;
                    break;
                  }
                }
                state.sliderTracking = pointerInside;
                if (pointerInside) {
                  obj.ticks.forEach((tk, idx) => {
                    if (
                      Math.abs(songMs - tk.time) <= 35 &&
                      !state!.sliderTicksHit?.has(idx)
                    ) {
                      state!.sliderTicksHit?.add(idx);
                      statsRef.current.combo++;
                      statsRef.current.maxCombo = Math.max(
                        statsRef.current.maxCombo,
                        statsRef.current.combo
                      );
                      statsRef.current.score += 10 * (1 + statsRef.current.combo / 25);
                      rhythmAudio.playTick();
                    }
                  });
                }
              }
              if (songMs > obj.endTime) {
                const ticksHit = state?.sliderTicksHit?.size || 0;
                const totalTicks = obj.ticks.length;
                const hadHead = Boolean(state?.hitTime);
                const heldEnd = Boolean(state?.sliderTracking);
                let label: HitEffect['label'] = 'MISS';
                let color = '#F43F5E';
                if (hadHead && heldEnd && ticksHit >= totalTicks * 0.7) {
                  label = '300';
                  color = '#38BDF8';
                  statsRef.current.c300++;
                  statsRef.current.combo++;
                  statsRef.current.score += 300 * (1 + statsRef.current.combo / 25);
                  statsRef.current.hp = Math.min(100, statsRef.current.hp + 5);
                } else if (hadHead || heldEnd || ticksHit > 0) {
                  label = '100';
                  color = '#34D399';
                  statsRef.current.c100++;
                  statsRef.current.combo++;
                  statsRef.current.score += 100 * (1 + statsRef.current.combo / 25);
                } else {
                  statsRef.current.miss++;
                  statsRef.current.combo = 0;
                  statsRef.current.hp = Math.max(0, statsRef.current.hp - 12);
                }
                statsRef.current.maxCombo = Math.max(
                  statsRef.current.maxCombo,
                  statsRef.current.combo
                );
                objStatesRef.current.set(obj.id, { ...(state || {}), judged: true });
                const endPos = getSliderBallPos(obj, obj.endTime);
                if (label === '300' || label === '100') {
                  rhythmAudio.playOsuHit(obj.hitSound);
                  spawnHitEffect(
                    mods.hitEffectId,
                    burstsRef.current,
                    particlesRef.current,
                    endPos.x,
                    endPos.y,
                    objColor,
                    label === '300',
                    songMs,
                    radius * 1.5
                  );
                } else {
                  rhythmAudio.playMiss();
                }
                effectsRef.current.push({
                  x: endPos.x,
                  y: endPos.y,
                  label,
                  color,
                  createdAt: songMs,
                });
              }
            } else if (obj.type === 'spinner' && songMs >= obj.time) {
              if (!state) {
                state = { judged: false, spinnerProgress: 0, spinnerAngle: 0 };
                objStatesRef.current.set(obj.id, state);
              }
              const firstPtr = pointersRef.current.values().next().value;
              if (firstPtr) {
                const ang = Math.atan2(firstPtr.y - 192, firstPtr.x - 256);
                if (state.spinnerPrevAngle !== undefined) {
                  let delta = ang - state.spinnerPrevAngle;
                  if (delta > Math.PI) delta -= Math.PI * 2;
                  if (delta < -Math.PI) delta += Math.PI * 2;
                  state.spinnerAngle = (state.spinnerAngle || 0) + delta;
                  state.spinnerProgress = Math.min(
                    1,
                    (state.spinnerProgress || 0) + Math.abs(delta) / (Math.PI * 6)
                  );
                }
                state.spinnerPrevAngle = ang;
              } else {
                state.spinnerPrevAngle = undefined;
              }
              if (songMs >= obj.endTime) {
                state.judged = true;
                const prog = state.spinnerProgress || 0;
                const label: HitEffect['label'] =
                  prog >= 0.75 ? '300' : prog >= 0.4 ? '100' : prog >= 0.15 ? '50' : 'MISS';
                const color =
                  label === '300'
                    ? '#38BDF8'
                    : label === '100'
                      ? '#34D399'
                      : label === '50'
                        ? '#FACC15'
                        : '#F43F5E';
                if (label === '300') {
                  statsRef.current.c300++;
                  statsRef.current.combo++;
                  statsRef.current.score += 300;
                } else if (label === '100') {
                  statsRef.current.c100++;
                  statsRef.current.combo++;
                  statsRef.current.score += 100;
                } else if (label === '50') {
                  statsRef.current.c50++;
                  statsRef.current.combo++;
                  statsRef.current.score += 50;
                } else {
                  statsRef.current.miss++;
                  statsRef.current.combo = 0;
                }
                statsRef.current.maxCombo = Math.max(
                  statsRef.current.maxCombo,
                  statsRef.current.combo
                );
                effectsRef.current.push({
                  x: 256,
                  y: 192,
                  label,
                  color,
                  createdAt: songMs,
                });
              }
            }
          }
        }
      }

      // === RENDER STAGE (Cached Static Background Blit) ===
      const activeBgImg =
        skin.bgMode === 'custom' && customSkinImgsRef.current.background
          ? customSkinImgsRef.current.background
          : bgImgRef.current;

      const osuSkinUi = getSkinUiTheme(skin);
      const bgId = activeBgImg ? `${activeBgImg.src}:${activeBgImg.naturalWidth}` : 'none';
      const bgCacheKey = `${w}x${h}|${bgId}|${activeMods.bgDim}|${osuSkinUi.bgBase}|${skin.themeStyle}`;
      if (!bgCacheCanvasRef.current) {
        bgCacheCanvasRef.current = document.createElement('canvas');
      }
      const bgCache = bgCacheCanvasRef.current;
      if (bgCacheKeyRef.current !== bgCacheKey || bgCache.width !== w || bgCache.height !== h) {
        bgCache.width = w;
        bgCache.height = h;
        bgCacheKeyRef.current = bgCacheKey;
        const bctx = bgCache.getContext('2d', { alpha: false });
        if (bctx) {
          bctx.fillStyle = osuSkinUi.bgBase;
          bctx.fillRect(0, 0, w, h);
          if (activeBgImg && activeBgImg.width > 0 && activeBgImg.height > 0) {
            const img = activeBgImg;
            const imgRatio = img.width / img.height;
            const canRatio = w / h;
            const dw = imgRatio > canRatio ? h * imgRatio : w;
            const dh = imgRatio > canRatio ? h : w / imgRatio;
            bctx.save();
            bctx.globalAlpha = Math.max(0.08, 1 - activeMods.bgDim);
            bctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
            bctx.restore();
          }
        }
      }
      ctx2d.drawImage(bgCache, 0, 0);

      renderAmbientThemeAtmosphere(
        ctx2d,
        skin.themeStyle,
        ambientRef.current,
        w,
        h,
        dpr,
        pausedRef.current ? 0 : rawDt
      );

      ctx2d.save();
      ctx2d.translate(offsetX, offsetY);
      ctx2d.scale(scale, scale);

      ctx2d.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx2d.lineWidth = 1.5;
      ctx2d.strokeRect(0, 0, 512, 384);

      const visibleObjs: OsuHitObject[] = [];
      for (let i = scanCursorRef.current; i < orderedHitObjects.length; i++) {
        const obj = orderedHitObjects[i];
        const st = objStatesRef.current.get(obj.id);
        if (st?.judged) continue;
        if (obj.time - preempt > songMs) break;
        if (obj.endTime + 250 < songMs) continue;
        visibleObjs.push(obj);
      }

      for (let i = 0; i < visibleObjs.length - 1; i++) {
        const a = visibleObjs[i];
        const b = visibleObjs[i + 1];
        if (a.type === 'spinner' || b.type === 'spinner' || b.newCombo) continue;
        const alpha = Math.max(0, Math.min(0.45, 1 - (b.time - songMs) / preempt));
        ctx2d.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.45})`;
        ctx2d.lineWidth = 2;
        ctx2d.setLineDash([4, 6]);
        ctx2d.beginPath();
        ctx2d.moveTo(a.x, a.y);
        ctx2d.lineTo(b.x, b.y);
        ctx2d.stroke();
        ctx2d.setLineDash([]);
      }

      for (let i = visibleObjs.length - 1; i >= 0; i--) {
        const obj = visibleObjs[i];
        const state = objStatesRef.current.get(obj.id);
        const color = activeColors[obj.comboColorIndex % activeColors.length];
        const timeUntil = obj.time - songMs;
        const opacity =
          timeUntil > preempt - fadeIn
            ? Math.max(0, Math.min(1, (preempt - timeUntil) / fadeIn))
            : 1;

        ctx2d.save();
        ctx2d.globalAlpha = opacity;

        if (obj.type === 'spinner') {
          const prog = state?.spinnerProgress || 0;
          const spinAng = state?.spinnerAngle || 0;
          ctx2d.strokeStyle = 'rgba(255,255,255,0.2)';
          ctx2d.lineWidth = 6;
          ctx2d.beginPath();
          ctx2d.arc(256, 192, 118, 0, Math.PI * 2);
          ctx2d.stroke();

          ctx2d.strokeStyle = activeColors[0];
          ctx2d.lineWidth = 6;
          ctx2d.beginPath();
          ctx2d.arc(256, 192, 118, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
          ctx2d.stroke();

          ctx2d.save();
          ctx2d.translate(256, 192);
          ctx2d.rotate(spinAng);
          ctx2d.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx2d.lineWidth = 3;
          ctx2d.beginPath();
          ctx2d.arc(0, 0, 32, 0, Math.PI * 2);
          ctx2d.moveTo(-48, 0);
          ctx2d.lineTo(48, 0);
          ctx2d.moveTo(0, -48);
          ctx2d.lineTo(0, 48);
          ctx2d.stroke();
          ctx2d.restore();

          ctx2d.fillStyle = '#fff';
          ctx2d.font = '700 16px "Outfit", sans-serif';
          ctx2d.textAlign = 'center';
          ctx2d.fillText('SPIN!', 256, 250);
          ctx2d.restore();
          continue;
        }

        if (obj.type === 'slider') {
          drawSliderPath(ctx2d, obj.curvePoints, radius * 1.9, skin.osu.ringBorder);
          drawSliderPath(ctx2d, obj.curvePoints, radius * 1.66, skin.osu.sliderTrack);
          drawSliderPath(ctx2d, obj.curvePoints, radius * 1.48, color, 0.35);

          for (let tIdx = 0; tIdx < obj.ticks.length; tIdx++) {
            if (state?.sliderTicksHit?.has(tIdx)) continue;
            const tk = obj.ticks[tIdx];
            ctx2d.fillStyle = '#fff';
            ctx2d.beginPath();
            ctx2d.arc(tk.x, tk.y, 4, 0, Math.PI * 2);
            ctx2d.fill();
          }

          if (obj.slides > 1 && obj.curvePoints.length >= 2) {
            const endPt = obj.curvePoints[obj.curvePoints.length - 1];
            const prevPt = obj.curvePoints[obj.curvePoints.length - 2];
            const ang = Math.atan2(prevPt.y - endPt.y, prevPt.x - endPt.x);
            ctx2d.save();
            ctx2d.translate(endPt.x, endPt.y);
            ctx2d.rotate(ang);
            ctx2d.fillStyle = '#fff';
            ctx2d.beginPath();
            ctx2d.moveTo(8, 0);
            ctx2d.lineTo(-6, -7);
            ctx2d.lineTo(-6, 7);
            ctx2d.closePath();
            ctx2d.fill();
            ctx2d.restore();
          }

          if (songMs >= obj.time && songMs <= obj.endTime) {
            const ball = getSliderBallPos(obj, songMs);
            if (state?.sliderTracking || mods.autoPlay) {
              ctx2d.strokeStyle = 'rgba(255,255,255,0.45)';
              ctx2d.lineWidth = 3;
              ctx2d.beginPath();
              ctx2d.arc(ball.x, ball.y, radius * 2.1, 0, Math.PI * 2);
              ctx2d.stroke();
            }
            ctx2d.fillStyle = '#fff';
            ctx2d.beginPath();
            ctx2d.arc(ball.x, ball.y, radius * 0.85, 0, Math.PI * 2);
            ctx2d.fill();
            ctx2d.fillStyle = color;
            ctx2d.beginPath();
            ctx2d.arc(ball.x, ball.y, radius * 0.55, 0, Math.PI * 2);
            ctx2d.fill();
          }
        }

        if (obj.type === 'circle' || songMs < obj.time) {
          const customCircleImg = obj.newCombo
            ? customSkinImgsRef.current.critical || customSkinImgsRef.current.tap
            : customSkinImgsRef.current.tap;

          ctx2d.fillStyle = color;
          ctx2d.beginPath();
          ctx2d.arc(obj.x, obj.y, radius, 0, Math.PI * 2);
          ctx2d.fill();

          if (customCircleImg) {
            ctx2d.save();
            ctx2d.beginPath();
            ctx2d.arc(obj.x, obj.y, radius * 0.9, 0, Math.PI * 2);
            ctx2d.clip();
            ctx2d.drawImage(
              customCircleImg,
              obj.x - radius * 0.95,
              obj.y - radius * 0.95,
              radius * 1.9,
              radius * 1.9
            );
            ctx2d.restore();
          }

          ctx2d.strokeStyle = skin.osu.ringBorder;
          ctx2d.lineWidth = Math.max(3, radius * 0.14);
          ctx2d.beginPath();
          ctx2d.arc(obj.x, obj.y, radius * 0.92, 0, Math.PI * 2);
          ctx2d.stroke();

          if (skin.themeStyle === 'christmas') {
            // Golden ornament cap & festive highlight arc
            ctx2d.fillStyle = '#FBBF24';
            ctx2d.fillRect(obj.x - radius * 0.16, obj.y - radius * 1.06, radius * 0.32, radius * 0.2);
          } else if (skin.themeStyle === 'cyber') {
            ctx2d.strokeStyle = 'rgba(255,255,255,0.45)';
            ctx2d.lineWidth = 1.5;
            ctx2d.beginPath();
            ctx2d.arc(obj.x, obj.y, radius * 0.72, 0, Math.PI * 2);
            ctx2d.stroke();
          }

          ctx2d.fillStyle = '#fff';
          ctx2d.font = `700 ${Math.round(radius * 0.82)}px "Outfit", sans-serif`;
          ctx2d.textAlign = 'center';
          ctx2d.textBaseline = 'middle';
          ctx2d.fillText(String(obj.comboNumber), obj.x, obj.y + 1);

          if (timeUntil > 0) {
            const approachScale = 1 + (timeUntil / preempt) * 2.3;
            ctx2d.strokeStyle = color;
            ctx2d.lineWidth = 3;
            ctx2d.beginPath();
            ctx2d.arc(obj.x, obj.y, radius * approachScale, 0, Math.PI * 2);
            ctx2d.stroke();
          }
        }

        ctx2d.restore();
      }

      renderBurstsAndParticles(
        ctx2d,
        mods.hitEffectId,
        burstsRef.current,
        particlesRef.current,
        songMs,
        pausedRef.current ? 0 : rawDt
      );

      effectsRef.current = effectsRef.current.filter((ef) => songMs - ef.createdAt < 450);
      for (const ef of effectsRef.current) {
        const age = (songMs - ef.createdAt) / 450;
        ctx2d.save();
        ctx2d.globalAlpha = Math.max(0, 1 - age);
        ctx2d.fillStyle = ef.color;
        ctx2d.font = '800 18px "Outfit", sans-serif';
        ctx2d.textAlign = 'center';
        ctx2d.fillText(ef.label, ef.x, ef.y - age * 14);
        ctx2d.restore();
      }

      if (mods.autoPlay) {
        const active = visibleObjs[0];
        if (active) {
          let cx = active.x;
          let cy = active.y;
          if (active.type === 'slider' && songMs >= active.time) {
            const pos = getSliderBallPos(active, songMs);
            cx = pos.x;
            cy = pos.y;
          }
          ctx2d.fillStyle = activeColors[0];
          ctx2d.strokeStyle = '#fff';
          ctx2d.lineWidth = 2.5;
          ctx2d.beginPath();
          ctx2d.arc(cx, cy, 11, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.stroke();
        }
      } else {
        for (const pt of pointersRef.current.values()) {
          ctx2d.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx2d.fillStyle = activeColors[0];
          ctx2d.lineWidth = 2;
          ctx2d.beginPath();
          ctx2d.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.stroke();
        }
      }

      ctx2d.restore();

      // Direct DOM HUD update (zero React re-renders, 60fps crisp updates!)
      if (now - lastHudUpdate >= 16) {
        lastHudUpdate = now;
        const s = statsRef.current;
        const tot = s.c300 + s.c100 + s.c50 + s.miss;
        const acc =
          tot > 0 ? ((s.c300 * 300 + s.c100 * 100 + s.c50 * 50) / (tot * 300)) * 100 : 100;

        if (scoreTextRef.current) {
          scoreTextRef.current.textContent = Math.round(s.score).toLocaleString().padStart(7, '0');
        }
        if (comboTextRef.current) {
          comboTextRef.current.textContent = `${s.combo}x COMBO`;
        }
        if (accTextRef.current) {
          accTextRef.current.textContent = `${acc.toFixed(1)}%`;
        }
        if (hpBarRef.current) {
          hpBarRef.current.style.width = `${Math.round(s.hp)}%`;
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
  }, [beatmap, audioBuffer, mods.speedMultiplier, mods.autoPlay, mods.noFail, mods.skinId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        togglePause();
        return;
      }
      if (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'x') {
        const first = pointersRef.current.values().next().value || { x: 256, y: 192 };
        const hit = registerTapAt(first.x, first.y, getCurrentSongMs());
        if (!hit && !pausedRef.current && !modsRef.current.autoPlay) {
          rhythmAudio.playEmptyTap('osu');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [beatmap, mods.speedMultiplier, mods.autoPlay]);

  const toOsuCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 256, y: 192 };
    const rect =
      canvasRectRef.current.width > 0 ? canvasRectRef.current : canvas.getBoundingClientRect();
    const dpr = canvas.width / Math.max(1, rect.width);
    const cx = (clientX - rect.left) * dpr;
    const cy = (clientY - rect.top) * dpr;
    const { scale, offsetX, offsetY } = layoutRef.current;
    const safeScale = Math.max(0.01, scale);
    return {
      x: (cx - offsetX) / safeScale,
      y: (cy - offsetY) / safeScale,
    };
  };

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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!audioScheduledRef.current && !pausedRef.current) {
      handleUnlockAudio();
    }
    const pt = toOsuCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);
    const hit = registerTapAt(pt.x, pt.y, getCurrentSongMs());
    if (!hit && !pausedRef.current && !modsRef.current.autoPlay) {
      rhythmAudio.playEmptyTap('osu');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId) && e.pointerType === 'touch') return;
    const pt = toOsuCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
  };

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
  }, []);

  const osuUiTheme = getSkinUiTheme(getSkinConfig(mods.skinId));

  return (
    <div
      ref={rootRef}
      className="fixed-app-screen z-50 flex flex-col select-none touch-canvas"
      style={{ backgroundColor: osuUiTheme.bgBase }}
    >
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between hud-safe py-2.5 sm:px-4 sm:py-3 pointer-events-none">
        <div className="flex items-center gap-4">
          <div className="w-28 sm:w-44 h-2.5 bg-white/10 rounded-full overflow-hidden border border-white/10">
            <div
              ref={hpBarRef}
              className="h-full bg-gradient-to-r from-rose-500 to-pink-400"
              style={{ width: '100%' }}
            />
          </div>
          <span ref={accTextRef} className="font-mono-num text-xs text-slate-300">
            100.0%
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div
              ref={scoreTextRef}
              className="font-mono-num text-lg sm:text-2xl font-bold text-white leading-none"
            >
              0000000
            </div>
            <div
              ref={comboTextRef}
              className="font-mono-num text-xs text-pink-400 font-semibold"
            >
              0x COMBO
            </div>
          </div>
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-colors"
              title={isFullscreen ? '退出全螢幕' : '全螢幕遊玩'}
              aria-label={isFullscreen ? '退出全螢幕' : '全螢幕遊玩'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-[18px] h-[18px]" />
              ) : (
                <Maximize2 className="w-[18px] h-[18px]" />
              )}
            </button>
            <button
              type="button"
              onClick={togglePause}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-colors"
              aria-label="暫停遊戲"
            >
              <Pause className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {fsHint && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2 rounded-xl bg-black/85 border border-white/20 text-xs text-slate-100 shadow-xl text-center pointer-events-none">
          {fsHint}
        </div>
      )}

      <div className="absolute top-0 left-0 right-0 h-0.5 bg-white/5 z-30 pointer-events-none">
        <div ref={progressBarRef} className="h-full bg-pink-500" style={{ width: '0%' }} />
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
              backgroundColor: osuUiTheme.surfaceElevated,
              borderColor: osuUiTheme.accentSecondary,
              borderRadius: osuUiTheme.radiusCard,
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
              backgroundColor: osuUiTheme.surfaceElevated,
              borderColor: osuUiTheme.accentSecondary,
              boxShadow: `0 0 40px ${osuUiTheme.cdGlowColor}`,
            }}
            className="w-28 h-28 rounded-full border-2 flex items-center justify-center"
          >
            <span
              className="font-display text-6xl font-black tabular-nums"
              style={{ color: osuUiTheme.accentSecondary }}
            >
              {resumeCountdown}
            </span>
          </div>
          <span
            className="mt-3 text-xs font-semibold tracking-widest"
            style={{ color: osuUiTheme.accentSecondary }}
          >
            準備繼續遊玩
          </span>
        </div>
      )}

      {paused && (
        <div className="absolute inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="my-auto w-full max-w-xs max-h-[92dvh] overflow-y-auto bg-[#131722] border border-white/10 rounded-2xl p-5 flex flex-col gap-2.5 text-center shrink-0">
            <h3 className="font-display text-xl font-bold text-white">遊戲暫停</h3>
            <p className="text-xs text-slate-400 truncate">
              {beatmap.title} · {beatmap.version}
            </p>
            {onUpdateAudioOffset && (
              <div className="mt-1 bg-white/[0.04] border border-white/10 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">音訊同步校正</span>
                  <span className="font-mono-num font-bold text-pink-300">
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
              className="mt-1 h-12 rounded-xl bg-pink-500 hover:bg-pink-400 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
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
    </div>
  );
};

function distSq(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

function getSliderBallPos(slider: OsuSliderObject, songMs: number) {
  const elapsed = Math.max(0, songMs - slider.time);
  const rawProgress = elapsed / Math.max(1, slider.durationPerSlide);
  const slideIdx = Math.min(slider.slides - 1, Math.floor(rawProgress));
  let frac = rawProgress - slideIdx;
  if (rawProgress >= slider.slides) frac = 1;
  const reverse = slideIdx % 2 === 1;
  return pointOnPolyline(slider.curvePoints, reverse ? 1 - frac : frac);
}

function drawSliderPath(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  width: number,
  color: string,
  alpha = 1
) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
  ctx.restore();
}
