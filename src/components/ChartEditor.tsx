import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Undo2,
  Trash2,
  UploadCloud,
  Gamepad2,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  Sparkles,
  Wand2,
  Download,
  BookmarkPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  CompactChartConnector,
  CompactChartNote,
  EditorSongSource,
  GameMods,
  LibraryEngine,
  ParsedOsuBeatmap,
  ParsedSekaiChart,
  SkinUiTheme,
} from '../types/rhythm';
import { rhythmAudio } from '../utils/soundFx';
import { auth, googleProvider, publishCommunityChart, signInWithGoogleSafe } from '../firebase';
import { getSkinConfig, getSkinUiTheme } from '../utils/skins';
import {
  analyzeAudioAndGenerateChart,
  type AutoChartDifficulty,
} from '../utils/autoChartGenerator';
import {
  buildSekaiSimLines,
  deduplicateSekaiConnectors,
  deduplicateSekaiNotes,
} from '../utils/sonolusParser';

interface ChartEditorProps {
  song: EditorSongSource;
  audioBuffer: AudioBuffer;
  initialEngine: LibraryEngine;
  initialNotes?: CompactChartNote[];
  initialConnectors?: CompactChartConnector[];
  skinUi?: SkinUiTheme;
  mods: GameMods;
  user: User | null;
  onPlayTestSekai: (
    chart: ParsedSekaiChart,
    title: string,
    artist: string,
    difficulty: string
  ) => void;
  onPlayTestOsu: (beatmap: ParsedOsuBeatmap) => void;
  onSaveLocalChart?: (payload: {
    engine: LibraryEngine;
    title: string;
    artist: string;
    difficultyLabel: string;
    rating: number;
    bpm: number;
    durationMs: number;
    notes: CompactChartNote[];
    connectors: CompactChartConnector[];
  }) => Promise<void> | void;
  onPublished: () => void;
  onExit: () => void;
}

type BrushKind = 'tap' | 'critical_tap' | 'flick' | 'slide' | 'trace';

export const ChartEditor: React.FC<ChartEditorProps> = ({
  song,
  audioBuffer,
  initialEngine,
  initialNotes,
  initialConnectors,
  skinUi,
  mods,
  user,
  onPlayTestSekai,
  onPlayTestOsu,
  onSaveLocalChart,
  onPublished,
  onExit,
}) => {
  const [engine, setEngine] = useState<LibraryEngine>(initialEngine);
  const [brush, setBrush] = useState<BrushKind>('tap');
  const [noteWidth, setNoteWidth] = useState<number>(1.5); // half-width in Sekai lane units (1=2lanes, 1.5=3lanes)
  const [snapDivisor, setSnapDivisor] = useState<number>(4); // 0=free, 4=1/4, 8=1/8
  const [bpm, setBpm] = useState<number>(Math.round(song.bpm || 120));
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);

  const [notes, setNotes] = useState<CompactChartNote[]>(() => initialNotes || []);
  const [connectors, setConnectors] = useState<CompactChartConnector[]>(() => initialConnectors || []);
  const [showAutoGen, setShowAutoGen] = useState(false);
  const [autoDiff, setAutoDiff] = useState<AutoChartDifficulty>('normal');

  // Publish modal state
  const [showPublish, setShowPublish] = useState(false);
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [diffLabel, setDiffLabel] = useState('MASTER');
  const [rating, setRating] = useState(26);
  const [authorName, setAuthorName] = useState(user?.displayName || 'RhythmMaker');
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [publishSuccess, setPublishSuccess] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const isMountedRef = useRef(true);
  const playTokenRef = useRef(0);
  const startCtxTimeRef = useRef(0);
  const isPlayingRef = useRef(false);
  const currentMsRef = useRef(0);
  const notesRef = useRef<CompactChartNote[]>([]);
  const connectorsRef = useRef<CompactChartConnector[]>([]);
  const activeSlidesRef = useRef<
    Map<
      number,
      {
        headId: string;
        headTimeMs: number;
        headLane: number;
        headSize: number;
        startY: number;
        startX: number;
        flickConverted: boolean;
      }
    >
  >(new Map());
  const laneFlashRef = useRef<Map<number, number>>(new Map());

  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const durationMs = Math.max(5000, Math.round(audioBuffer.duration * 1000));
  const skin = getSkinConfig(mods.skinId);
  const editorUi = skinUi || getSkinUiTheme(skin);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      playTokenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!song.coverUrl) {
      bgImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      bgImgRef.current = img;
    };
    img.src = song.coverUrl;
  }, [song.coverUrl]);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    connectorsRef.current = connectors;
  }, [connectors]);

  useEffect(() => {
    if (user?.displayName) setAuthorName(user.displayName);
  }, [user]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showPublish) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentMsRef.current - 1500);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentMsRef.current + 1500);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setNotes((prev) => {
          if (prev.length === 0) return prev;
          const next = prev.slice(0, -1);
          const ids = new Set(next.map((n) => n.id));
          setConnectors((cPrev) => cPrev.filter((c) => ids.has(c.headId) && ids.has(c.tailId)));
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPublish, playbackRate, durationMs]);

  const stopAudio = () => {
    playTokenRef.current += 1;
    if (sourceRef.current) {
      try {
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  };

  const startPlayback = (fromMs: number) => {
    stopAudio();
    const myToken = ++playTokenRef.current;
    const ctx = rhythmAudio.ensureContext();
    if (!rhythmAudio.bgmGain) return;
    const clamped = Math.max(0, Math.min(durationMs - 100, fromMs));
    const launch = () => {
      if (!isMountedRef.current || myToken !== playTokenRef.current) return;
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.playbackRate.value = playbackRate;
      src.connect(rhythmAudio.bgmGain!);
      const when = ctx.currentTime + 0.015;
      src.start(when, clamped / 1000);
      startCtxTimeRef.current = when - clamped / (1000 * playbackRate);
      sourceRef.current = src;
      isPlayingRef.current = true;
      setIsPlaying(true);
    };
    if (ctx.state === 'running') {
      launch();
    } else {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') launch();
        })
        .catch(() => {});
    }
  };

  const togglePlayback = () => {
    if (isPlayingRef.current) {
      const ctx = rhythmAudio.ensureContext();
      const pos = (ctx.currentTime - startCtxTimeRef.current) * 1000 * playbackRate;
      currentMsRef.current = pos;
      setCurrentMs(pos);
      stopAudio();
    } else {
      startPlayback(currentMsRef.current);
    }
  };

  const seekTo = (ms: number) => {
    const clamped = Math.max(0, Math.min(durationMs, ms));
    currentMsRef.current = clamped;
    setCurrentMs(clamped);
    if (isPlayingRef.current) {
      startPlayback(clamped);
    }
  };

  const snapTime = (rawMs: number): number => {
    if (!snapDivisor || bpm <= 0) return Math.round(rawMs);
    const stepMs = 60000 / bpm / (snapDivisor / 4);
    return Math.max(0, Math.round(Math.round(rawMs / stepMs) * stepMs));
  };

  const snapSekaiLane = (rawLane: number): number => {
    // Snap cleanly to integer lane slots inside [-5, +5]
    const clamped = Math.max(-6 + noteWidth, Math.min(6 - noteWidth, rawLane));
    return Math.round(clamped * 2) / 2;
  };

  // Record note by touching stage (just like playing!)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    const rect = canvas.getBoundingClientRect();
    const nowSongMs = isPlayingRef.current
      ? (rhythmAudio.ensureContext().currentTime - startCtxTimeRef.current) * 1000 * playbackRate
      : currentMsRef.current;
    const tMs = snapTime(nowSongMs);

    if (engine === 'sekai') {
      const w = rect.width;
      const h = rect.height;
      const isLandscape = w > h * 1.15;
      const cx = w / 2;
      const topY = isLandscape ? 0 : h * 0.015;
      const judgeY = isLandscape ? h * 0.67 : h * 0.72;
      const bottomHalfW = isLandscape ? Math.min(w * 0.42, h * 0.70) : Math.min(w * 0.465, h * 0.66);
      const topHalfW = bottomHalfW * 0.06;
      const relY = e.clientY - rect.top;
      const tapHalfW =
        relY > judgeY
          ? topHalfW +
            (bottomHalfW - topHalfW) * Math.min(1.62, (relY - topY) / Math.max(1, judgeY - topY))
          : bottomHalfW;
      const rawLane = ((e.clientX - rect.left - cx) / tapHalfW) * 6;
      const lane = snapSekaiLane(rawLane);

      const flashSubs = (centerLane: number, widthHalf: number, atMs: number) => {
        const nL = centerLane - widthHalf;
        const nR = centerLane + widthHalf;
        for (let sub = 0; sub < 12; sub++) {
          const sL = -6 + sub;
          const sR = sL + 1;
          if (sR > nL + 0.08 && sL < nR - 0.08) {
            laneFlashRef.current.set(sub, atMs);
          }
        }
      };

      if (brush === 'slide') {
        const dup = notesRef.current.some(
          (n) => Math.abs(n.timeMs - tMs) <= 2 && Math.abs(n.lane - lane) < 0.1
        );
        if (dup) return;
        const headId = `ed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const headNote: CompactChartNote = {
          id: headId,
          timeMs: tMs,
          lane,
          size: noteWidth,
          kind: 'slide_start',
        };
        setNotes((prev) => {
          if (prev.some((n) => Math.abs(n.timeMs - tMs) <= 2 && Math.abs(n.lane - lane) < 0.1)) {
            return prev;
          }
          return [...prev, headNote].sort((a, b) => a.timeMs - b.timeMs);
        });
        rhythmAudio.playSekaiTap(false);
        flashSubs(lane, noteWidth, performance.now());
        activeSlidesRef.current.set(e.pointerId, {
          headId,
          headTimeMs: tMs,
          headLane: lane,
          headSize: noteWidth,
          startY: e.clientY,
          startX: e.clientX,
          flickConverted: false,
        });
      } else {
        const dup = notesRef.current.some(
          (n) => Math.abs(n.timeMs - tMs) <= 2 && Math.abs(n.lane - lane) < 0.1
        );
        if (dup) return;
        const noteId = `ed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const kind: CompactChartNote['kind'] =
          brush === 'critical_tap'
            ? 'critical_tap'
            : brush === 'flick'
              ? 'flick'
              : brush === 'trace'
                ? 'trace'
                : 'tap';
        const newNote: CompactChartNote = {
          id: noteId,
          timeMs: tMs,
          lane,
          size: noteWidth,
          kind,
          flickDirection: 0,
        };
        setNotes((prev) => {
          if (prev.some((n) => Math.abs(n.timeMs - tMs) <= 2 && Math.abs(n.lane - lane) < 0.1)) {
            return prev;
          }
          return [...prev, newNote].sort((a, b) => a.timeMs - b.timeMs);
        });
        flashSubs(lane, noteWidth, performance.now());

        if (kind === 'flick') rhythmAudio.playSekaiFlick(false);
        else if (kind === 'trace') rhythmAudio.playTick();
        else rhythmAudio.playSekaiTap(kind === 'critical_tap');

        // Also track swipe-up to auto-convert tap -> flick!
        activeSlidesRef.current.set(e.pointerId, {
          headId: noteId,
          headTimeMs: tMs,
          headLane: lane,
          headSize: noteWidth,
          startY: e.clientY,
          startX: e.clientX,
          flickConverted: kind === 'flick',
        });
      }
    } else {
      // osu! 512x384 stage tap recording
      const dpr = canvas.width / rect.width;
      const cx = (e.clientX - rect.left) * dpr;
      const cy = (e.clientY - rect.top) * dpr;
      const w = canvas.width;
      const h = canvas.height;
      const scale = Math.min((w * 0.84) / 512, (h * 0.78) / 384);
      const offX = (w - 512 * scale) / 2;
      const offY = h * 0.12 + (h * 0.78 - 384 * scale) / 2;
      const osuX = Math.max(24, Math.min(488, Math.round((cx - offX) / scale)));
      const osuY = Math.max(24, Math.min(360, Math.round((cy - offY) / scale)));

      const newNote: CompactChartNote = {
        id: `ed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timeMs: tMs,
        lane: osuX,
        y: osuY,
        size: 1,
        kind: 'tap',
      };
      setNotes((prev) => {
        if (
          prev.some(
            (n) =>
              Math.abs(n.timeMs - tMs) <= 2 &&
              Math.hypot(n.lane - osuX, (n.y ?? 192) - osuY) < 12
          )
        ) {
          return prev;
        }
        return [...prev, newNote].sort((a, b) => a.timeMs - b.timeMs);
      });
      rhythmAudio.playOsuHit(0);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (engine !== 'sekai') return;
    const active = activeSlidesRef.current.get(e.pointerId);
    if (!active) return;

    // Swipe up converts Tap -> Flick during live charting!
    if (brush !== 'slide' && !active.flickConverted) {
      const dy = e.clientY - active.startY;
      if (dy < -18) {
        active.flickConverted = true;
        rhythmAudio.playSekaiFlick(false);
        setNotes((prev) =>
          prev.map((n) => (n.id === active.headId ? { ...n, kind: 'flick' } : n))
        );
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const active = activeSlidesRef.current.get(e.pointerId);
    activeSlidesRef.current.delete(e.pointerId);
    if (!active || engine !== 'sekai' || brush !== 'slide') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const isLandscape = w > h * 1.15;
    const cx = w / 2;
    const topY = isLandscape ? 0 : h * 0.015;
    const judgeY = isLandscape ? h * 0.67 : h * 0.72;
    const bottomHalfW = isLandscape ? Math.min(w * 0.42, h * 0.70) : Math.min(w * 0.465, h * 0.66);
    const topHalfW = bottomHalfW * 0.06;
    const relY = e.clientY - rect.top;
    const tapHalfW =
      relY > judgeY
        ? topHalfW +
          (bottomHalfW - topHalfW) * Math.min(1.62, (relY - topY) / Math.max(1, judgeY - topY))
        : bottomHalfW;
    const rawLane = ((e.clientX - rect.left - cx) / tapHalfW) * 6;
    const tailLane = snapSekaiLane(rawLane);

    const nowSongMs = isPlayingRef.current
      ? (rhythmAudio.ensureContext().currentTime - startCtxTimeRef.current) * 1000 * playbackRate
      : currentMsRef.current;
    const tailTime = snapTime(nowSongMs);

    if (tailTime - active.headTimeMs >= 90) {
      const tailId = `ed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const tailNote: CompactChartNote = {
        id: tailId,
        timeMs: tailTime,
        lane: tailLane,
        size: active.headSize,
        kind: 'slide_end',
      };
      const conn: CompactChartConnector = {
        headId: active.headId,
        tailId,
        headTimeMs: active.headTimeMs,
        tailTimeMs: tailTime,
        headLane: active.headLane,
        tailLane,
        headSize: active.headSize,
        tailSize: active.headSize,
        critical: false,
      };
      setNotes((prev) => [...prev, tailNote].sort((a, b) => a.timeMs - b.timeMs));
      setConnectors((prev) => [...prev, conn]);
      rhythmAudio.playTick();
    }
  };

  // Render live preview canvas
  useEffect(() => {
    let rafId = 0;
    let lastUiSync = 0;
    const approachMs = Math.max(300, Math.min(1200, 5500 / Math.max(4, mods.sekaiNoteSpeed)));

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx =
        canvas.getContext('2d', { alpha: false, desynchronized: true }) ||
        canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.floor(rect.width * dpr);
      const targetH = Math.floor(rect.height * dpr);
      if (targetW <= 0 || targetH <= 0) return;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const w = canvas.width;
      const h = canvas.height;

      let songMs = currentMsRef.current;
      if (isPlayingRef.current) {
        const audioCtx = rhythmAudio.ensureContext();
        songMs = (audioCtx.currentTime - startCtxTimeRef.current) * 1000 * playbackRate;
        currentMsRef.current = songMs;
        if (songMs >= durationMs) {
          stopAudio();
          currentMsRef.current = 0;
          setCurrentMs(0);
        }
      }

      if (now - lastUiSync > 90 && isPlayingRef.current) {
        lastUiSync = now;
        setCurrentMs(songMs);
      }

      ctx.fillStyle = editorUi.bgBase;
      ctx.fillRect(0, 0, w, h);

      if (bgImgRef.current && bgImgRef.current.width > 0 && bgImgRef.current.height > 0) {
        const img = bgImgRef.current;
        const imgRatio = img.width / img.height;
        const canRatio = w / h;
        const dw = imgRatio > canRatio ? h * imgRatio : w;
        const dh = imgRatio > canRatio ? h : w / imgRatio;
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        ctx.restore();
      }

      if (engine === 'sekai') {
        const isLandscape = w > h * 1.15;
        const cx = w / 2;
        const topY = isLandscape ? 0 : h * 0.015;
        const judgeY = isLandscape ? h * 0.67 : h * 0.72;
        const bottomHalfW = isLandscape
          ? Math.min(w * 0.42, h * 0.70)
          : Math.min(w * 0.465, h * 0.66);
        const topHalfW = bottomHalfW * 0.06;

        const proj = (laneVal: number, progress: number) => {
          const p = Math.max(-0.2, Math.min(1.42, progress));
          const depth = Math.pow(Math.max(0, p), 1.85) * (p < 0 ? -1 : 1);
          const y = topY + (judgeY - topY) * depth;
          const halfW = topHalfW + (bottomHalfW - topHalfW) * depth;
          const x = cx + (laneVal / 6) * halfW;
          return { x, y, halfW, depth };
        };

        const botProg = Math.min(
          1.36,
          Math.max(1.15, Math.pow((h - topY) / Math.max(1, judgeY - topY), 1 / 1.85))
        );
        const botL = proj(-6, botProg);
        const botR = proj(6, botProg);

        // Stage trapezoid
        ctx.beginPath();
        ctx.moveTo(cx - topHalfW, topY);
        ctx.lineTo(cx + topHalfW, topY);
        ctx.lineTo(botR.x, botR.y);
        ctx.lineTo(botL.x, botL.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(13, 18, 30, 0.92)';
        ctx.fill();

        // Subtle 12 sub-zone hairlines
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = Math.max(1, dpr * 0.75);
        ctx.beginPath();
        for (let l = -5; l <= 5; l += 2) {
          const tP = proj(l, 0);
          const bP = proj(l, botProg);
          ctx.moveTo(tP.x, tP.y);
          ctx.lineTo(bP.x, bP.y);
        }
        ctx.stroke();

        // 6 Main vertical dividers
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = Math.max(1, dpr);
        ctx.beginPath();
        for (let l = -6; l <= 6; l += 2) {
          const tP = proj(l, 0);
          const bP = proj(l, botProg);
          ctx.moveTo(tP.x, tP.y);
          ctx.lineTo(bP.x, bP.y);
        }
        ctx.stroke();

        // Beat grid lines when BPM > 0
        if (bpm > 0) {
          const beatMs = 60000 / bpm;
          const firstBeat = Math.floor(songMs / beatMs) * beatMs;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
          for (let bt = firstBeat; bt <= songMs + approachMs; bt += beatMs) {
            const prog = 1 - (bt - songMs) / approachMs;
            if (prog < 0 || prog > 1.02) continue;
            const p1 = proj(-6, prog);
            const p2 = proj(6, prog);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }

        // Connectors
        for (const conn of connectorsRef.current) {
          if (conn.tailTimeMs < songMs - 100 || conn.headTimeMs > songMs + approachMs) continue;
          const pH = Math.max(0, Math.min(1.04, 1 - (conn.headTimeMs - songMs) / approachMs));
          const pT = Math.max(0, Math.min(1.04, 1 - (conn.tailTimeMs - songMs) / approachMs));
          const hL = proj(conn.headLane - conn.headSize, pH);
          const hR = proj(conn.headLane + conn.headSize, pH);
          const tL = proj(conn.tailLane - conn.tailSize, pT);
          const tR = proj(conn.tailLane + conn.tailSize, pT);
          ctx.beginPath();
          ctx.moveTo(hL.x, hL.y);
          ctx.lineTo(tL.x, tL.y);
          ctx.lineTo(tR.x, tR.y);
          ctx.lineTo(hR.x, hR.y);
          ctx.closePath();
          ctx.fillStyle = skin.sekai.connectorNormal;
          ctx.fill();
        }

        // 6 Main receptor slots each divided into 2 sub-zones (12 sub-zones total) + tap flashes
        const stageSpan = Math.max(120, judgeY - topY);
        const slotUnitW = bottomHalfW / 3;
        const sekaiBarThickness = Math.max(
          28 * dpr,
          Math.min(slotUnitW * 0.44, Math.max(33 * dpr, stageSpan * 0.094))
        );
        const halfDepthSpan = Math.min(0.08, (sekaiBarThickness / stageSpan) * 0.5);
        const sTopP = Math.pow(1 - halfDepthSpan, 1 / 1.85);
        const sBotP = Math.pow(1 + halfDepthSpan, 1 / 1.85);
        for (let sub = 0; sub < 12; sub++) {
          const tFlash = laneFlashRef.current.get(sub);
          if (tFlash !== undefined) {
            const age = (now - tFlash) / 200;
            if (age >= 1) {
              laneFlashRef.current.delete(sub);
            } else {
              const l0 = -6 + sub;
              const l1 = l0 + 1;
              const pT0 = proj(l0, sTopP);
              const pT1 = proj(l1, sTopP);
              const pB0 = proj(l0, sBotP);
              const pB1 = proj(l1, sBotP);
              const pE0 = proj(l0, botProg);
              const pE1 = proj(l1, botProg);

              ctx.save();
              ctx.globalAlpha = (1 - age) * 0.65;
              ctx.fillStyle = skin.sekai.tapFill;
              ctx.beginPath();
              ctx.moveTo(pT0.x, pT0.y);
              ctx.lineTo(pT1.x, pT1.y);
              ctx.lineTo(pB1.x, pB1.y);
              ctx.lineTo(pB0.x, pB0.y);
              ctx.closePath();
              ctx.fill();

              const lowerGrad = ctx.createLinearGradient(0, pB0.y, 0, pE0.y);
              lowerGrad.addColorStop(0, skin.sekai.tapFill);
              lowerGrad.addColorStop(1, 'rgba(20, 230, 211, 0)');
              ctx.globalAlpha = (1 - age) * 0.36;
              ctx.fillStyle = lowerGrad;
              ctx.beginPath();
              ctx.moveTo(pB0.x, pB0.y);
              ctx.lineTo(pB1.x, pB1.y);
              ctx.lineTo(pE1.x, pE1.y);
              ctx.lineTo(pE0.x, pE0.y);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }
        }

        for (let slot = 0; slot < 6; slot++) {
          const l0 = -6 + slot * 2;
          const lMid = l0 + 1;
          const l1 = l0 + 2;
          const pT0 = proj(l0, sTopP);
          const pTM = proj(lMid, sTopP);
          const pT1 = proj(l1, sTopP);
          const pB0 = proj(l0, sBotP);
          const pBM = proj(lMid, sBotP);
          const pB1 = proj(l1, sBotP);

          ctx.strokeStyle = 'rgba(190, 232, 255, 0.22)';
          ctx.lineWidth = Math.max(1, dpr * 0.85);
          ctx.beginPath();
          ctx.moveTo(pTM.x, pTM.y);
          ctx.lineTo(pBM.x, pBM.y);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(190, 232, 255, 0.5)';
          ctx.lineWidth = Math.max(1.2, dpr);
          ctx.beginPath();
          ctx.moveTo(pT0.x, pT0.y);
          ctx.lineTo(pT1.x, pT1.y);
          ctx.lineTo(pB1.x, pB1.y);
          ctx.lineTo(pB0.x, pB0.y);
          ctx.closePath();
          ctx.stroke();
        }

        // Judgment line
        const jL = proj(-6, 1);
        const jR = proj(6, 1);
        ctx.strokeStyle = skin.sekai.judgeLine;
        ctx.lineWidth = Math.max(2.5, dpr * 2);
        ctx.beginPath();
        ctx.moveTo(jL.x, jL.y);
        ctx.lineTo(jR.x, jR.y);
        ctx.stroke();

        // Recorded notes preview
        for (const n of notesRef.current) {
          const prog = 1 - (n.timeMs - songMs) / approachMs;
          if (prog < 0 || prog > 1.08) continue;
          const pL = proj(n.lane - n.size, prog);
          const pR = proj(n.lane + n.size, prog);
          const pC = proj(n.lane, prog);
          const nw = Math.max(12, pR.x - pL.x);
          const nh = Math.max(5.5 * dpr, sekaiBarThickness * (0.2 + 0.8 * pC.depth));
          const isTick = n.kind === 'slide_tick' || n.kind === 'critical_slide_tick';
          const isTrace = n.kind === 'trace' || n.kind === 'critical_trace';
          const isCrit = n.kind.startsWith('critical_');
          if (isTick) {
            const rad = Math.max(6 * dpr, nh * 0.55);
            ctx.fillStyle = isCrit ? skin.sekai.critFill : skin.sekai.slideFill;
            ctx.beginPath();
            ctx.moveTo(pC.x, pC.y - rad);
            ctx.lineTo(pC.x + rad, pC.y);
            ctx.lineTo(pC.x, pC.y + rad);
            ctx.lineTo(pC.x - rad, pC.y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = Math.max(1.5, dpr);
            ctx.stroke();
            continue;
          }
          ctx.fillStyle = isCrit
            ? skin.sekai.critFill
            : n.kind.includes('flick')
              ? skin.sekai.flickFill
              : isTrace
                ? 'rgba(56, 189, 248, 0.88)'
                : n.kind.includes('slide')
                  ? skin.sekai.slideFill
                  : skin.sekai.tapFill;
          const drawH = isTrace ? nh * 0.48 : nh;
          ctx.fillRect(pL.x + 1, pC.y - drawH / 2, nw - 2, drawH);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.8, drawH * 0.14);
          ctx.strokeRect(pL.x + 1, pC.y - drawH / 2, nw - 2, drawH);
        }
      } else {
        // osu! Editor preview stage
        const scale = Math.min((w * 0.84) / 512, (h * 0.78) / 384);
        const offX = (w - 512 * scale) / 2;
        const offY = h * 0.12 + (h * 0.78 - 384 * scale) / 2;
        ctx.save();
        ctx.translate(offX, offY);
        ctx.scale(scale, scale);
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(0, 0, 512, 384);

        for (const n of notesRef.current) {
          const dt = n.timeMs - songMs;
          if (dt < -180 || dt > 900) continue;
          const yPos = n.y ?? 192;
          const alpha = dt < 0 ? Math.max(0, 1 + dt / 180) : Math.min(1, 1 - dt / 900);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#FF4D8D';
          ctx.beginPath();
          ctx.arc(n.lane, yPos, 32, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.stroke();
          if (dt > 0) {
            ctx.strokeStyle = '#FF4D8D';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(n.lane, yPos, 32 * (1 + (dt / 900) * 2), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      stopAudio();
    };
  }, [engine, bpm, playbackRate, durationMs, mods]);

  const handlePlayTest = () => {
    stopAudio();
    if (notes.length === 0) return;
    if (engine === 'sekai') {
      const dedupedNotes = deduplicateSekaiNotes(
        notes.map((n) => ({
          id: n.id,
          timeMs: n.timeMs,
          beat: (n.timeMs / 60000) * bpm,
          lane: n.lane,
          size: n.size,
          kind: n.kind,
          critical: n.kind.startsWith('critical_'),
          flickDirection: n.flickDirection ?? 0,
          isHead: n.kind === 'slide_start' || n.kind === 'critical_slide_start',
          isTail:
            n.kind === 'slide_end' ||
            n.kind === 'critical_slide_end' ||
            n.kind === 'slide_end_flick' ||
            n.kind === 'critical_slide_end_flick',
        }))
      );
      const dedupedConnectors = deduplicateSekaiConnectors(
        connectors.map((c) => ({
          ...c,
          ease: 'linear' as const,
        }))
      );
      const parsed: ParsedSekaiChart = {
        bgmOffsetMs: 0,
        bpm,
        durationMs,
        notes: dedupedNotes,
        connectors: dedupedConnectors,
        simLines: buildSekaiSimLines(dedupedNotes),
      };
      onPlayTestSekai(parsed, title, artist, diffLabel);
    } else {
      const sorted = [...notes].sort((a, b) => a.timeMs - b.timeMs);
      const dedupedOsu: CompactChartNote[] = [];
      for (const n of sorted) {
        if (
          dedupedOsu.some(
            (p) =>
              Math.abs(p.timeMs - n.timeMs) <= 2 &&
              Math.hypot(p.lane - n.lane, (p.y ?? 192) - (n.y ?? 192)) < 4
          )
        ) {
          continue;
        }
        dedupedOsu.push(n);
      }
      const parsed: ParsedOsuBeatmap = {
        title,
        artist,
        creator: authorName,
        version: diffLabel,
        audioFilename: song.osuAudioFilename || '',
        backgroundFilename: '',
        mode: 0,
        hp: 5,
        cs: 4,
        ar: 9,
        od: 8,
        sliderMultiplier: 1.4,
        sliderTickRate: 1,
        comboColors: skin.osu.comboColors,
        timingPoints: [{ time: 0, beatLength: 60000 / bpm, meter: 4, uninherited: true, svMultiplier: 1 }],
        hitObjects: dedupedOsu.map((n, idx) => ({
          id: idx,
          x: n.lane,
          y: n.y ?? 192,
          time: n.timeMs,
          endTime: n.timeMs,
          type: 'circle',
          newCombo: idx % 4 === 0,
          comboColorIndex: Math.floor(idx / 4) % 4,
          comboNumber: (idx % 4) + 1,
          hitSound: 0,
        })),
        durationMs,
      };
      onPlayTestOsu(parsed);
    }
  };

  const handlePublish = async () => {
    if (notes.length === 0) {
      setPublishError('請先錄製至少 1 個音符再上傳！');
      return;
    }
    try {
      setPublishing(true);
      setPublishError('');
      let activeUser = auth.currentUser;
      if (!activeUser) {
        activeUser = await signInWithGoogleSafe(auth, googleProvider);
        if (!activeUser) {
          setPublishError('尚未完成 Google 登入，請選擇 Google 帳號後再試一次');
          setPublishing(false);
          return;
        }
      }
      const chartId = `chart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await publishCommunityChart({
        chartId,
        authorId: activeUser.uid,
        authorName: authorName.trim() || activeUser.displayName || 'Creator',
        engine,
        title: title.trim() || song.title,
        artist: artist.trim() || song.artist,
        difficultyLabel: diffLabel.trim() || 'CUSTOM',
        rating,
        bpm,
        coverUrl: song.coverUrl,
        audioSourceType: song.audioSourceType,
        audioSourceUrl: song.audioSourceUrl,
        osuSetId: song.osuSetId,
        osuAudioFilename: song.osuAudioFilename,
        notes,
        connectors,
        durationMs,
        isPublic: true,
      });
      setPublishSuccess(true);
      setTimeout(() => {
        setShowPublish(false);
        onPublished();
      }, 900);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : String(err));
    } finally {
      setPublishing(false);
    }
  };

  const handleRunAutoGenerate = (diff: AutoChartDifficulty) => {
    const generated = analyzeAudioAndGenerateChart(audioBuffer, {
      engine,
      difficulty: diff,
      title,
      artist,
      coverUrl: song.coverUrl,
      skinId: mods.skinId,
    });
    setBpm(generated.bpm);
    setNotes(generated.notes);
    setConnectors(generated.connectors);
    setDiffLabel(generated.difficultyLabel);
    setRating(generated.rating);
    setShowAutoGen(false);
    rhythmAudio.playSekaiTap(true);
  };

  const handleExportChartJson = () => {
    if (notes.length === 0) return;
    const payload = {
      title,
      artist,
      engine,
      bpm,
      difficultyLabel: diffLabel,
      rating,
      durationMs,
      notes,
      connectors,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'chart').replace(/[^\w\u4e00-\u9fff-]+/g, '_')}_${engine}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className="fixed-app-screen z-50 flex flex-col select-none"
      style={{ backgroundColor: editorUi.bgBase, background: editorUi.bgGradient }}
    >
      {/* Top Editor Controls */}
      <div
        className="border-b px-3 sm:px-5 px-safe py-2 flex items-center justify-between gap-2 backdrop-blur-xl"
        style={{ backgroundColor: editorUi.headerBg, borderColor: editorUi.borderColor }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onExit();
            }}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 text-slate-200"
            aria-label="離開製譜器"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{title}</div>
            <div className="font-mono-num text-[11px] text-slate-400">
              {notes.length} 音符 · {bpm} BPM · {(currentMs / 1000).toFixed(1)}s
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setEngine((e) => (e === 'sekai' ? 'osu' : 'sekai'))}
            className="h-9 px-2.5 rounded-lg bg-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap"
          >
            {engine === 'sekai' ? 'SEKAI 模式' : 'osu! 模式'}
          </button>
          <button
            type="button"
            onClick={() => setShowAutoGen((v) => !v)}
            style={{
              backgroundColor: `${editorUi.accentSecondary}24`,
              borderColor: `${editorUi.accentSecondary}66`,
            }}
            className="h-9 px-2.5 rounded-lg border text-xs font-bold text-white flex items-center gap-1 whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5" style={{ color: editorUi.accentSecondary }} />
            <span className="hidden sm:inline">自動生譜</span>
          </button>
          <button
            type="button"
            onClick={handlePlayTest}
            disabled={notes.length === 0}
            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            試玩
          </button>
          {onSaveLocalChart && (
            <button
              type="button"
              disabled={notes.length === 0}
              onClick={() => {
                stopAudio();
                void onSaveLocalChart({
                  engine,
                  title: title.trim() || song.title,
                  artist: artist.trim() || song.artist,
                  difficultyLabel: diffLabel.trim() || 'CUSTOM',
                  rating,
                  bpm,
                  durationMs,
                  notes,
                  connectors,
                });
              }}
              className="h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">存至本機</span>
            </button>
          )}
          {song.isLocalAudio ||
          (!song.audioSourceUrl?.trim() && !(song.audioSourceType === 'osu_set' && song.osuSetId)) ? (
            <button
              type="button"
              disabled={notes.length === 0}
              onClick={handleExportChartJson}
              style={{
                backgroundColor: editorUi.accentPrimary,
                color: editorUi.accentOnPrimary,
              }}
              className="h-9 px-3 rounded-lg disabled:opacity-40 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              匯出
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setPublishSuccess(false);
                setPublishError('');
                setShowPublish(true);
              }}
              style={{
                backgroundColor: editorUi.accentPrimary,
                color: editorUi.accentOnPrimary,
              }}
              className="h-9 px-3 rounded-lg text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              上傳社群
            </button>
          )}
        </div>
      </div>

      {showAutoGen && (
        <div
          className="border-b px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2"
          style={{ backgroundColor: editorUi.surfaceElevated, borderColor: editorUi.borderColor }}
        >
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5" style={{ color: editorUi.accentPrimary }} />
            自動分析音軌節拍生成 {engine === 'sekai' ? 'SEKAI' : 'osu!'} 譜面：
          </span>
          <div className="flex items-center gap-1.5">
            {(['easy', 'normal', 'hard', 'expert'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setAutoDiff(d);
                  handleRunAutoGenerate(d);
                }}
                style={
                  autoDiff === d
                    ? { backgroundColor: editorUi.accentPrimary, color: editorUi.accentOnPrimary }
                    : undefined
                }
                className={`h-8 px-2.5 rounded-lg text-xs font-bold uppercase ${
                  autoDiff === d ? '' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Live Play-to-Chart Canvas */}
      <div className="relative flex-1 min-h-0">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="w-full h-full block touch-canvas"
        />
        <div className="hidden sm:flex absolute top-3 left-3 pointer-events-none bg-black/55 backdrop-blur-sm border border-white/10 rounded-xl px-3 py-1.5 text-[11px] text-slate-200 items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-teal-400" />
          <span>
            {engine === 'sekai'
              ? '點擊軌道即時製譜（上滑 Flick、拖曳長條 · 空白鍵播放/暫停 · Ctrl+Z 復原）'
              : '播放音樂後點擊畫面圓點位置即時製譜（空白鍵播放/暫停 · Ctrl+Z 復原）'}
          </span>
        </div>
      </div>

      {/* Bottom Thumb Toolbar: Timeline + Brushes + Playback */}
      <div
        className="border-t px-3 sm:px-5 px-safe py-2 pb-safe space-y-2 backdrop-blur-xl"
        style={{ backgroundColor: editorUi.headerBg, borderColor: editorUi.borderColor }}
      >
        {/* Timeline Scrubber */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlayback}
            style={{ backgroundColor: editorUi.accentPrimary, color: editorUi.accentOnPrimary }}
            className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center shrink-0"
            aria-label={isPlaying ? '暫停' : '播放'}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
          </button>
          <input
            type="range"
            min={0}
            max={durationMs}
            step={50}
            value={Math.min(durationMs, currentMs)}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="flex-1 accent-teal-400"
          />
          <button
            type="button"
            onClick={() => {
              setNotes((prev) => {
                const next = prev.slice(0, -1);
                const ids = new Set(next.map((n) => n.id));
                setConnectors((cPrev) => cPrev.filter((c) => ids.has(c.headId) && ids.has(c.tailId)));
                return next;
              });
            }}
            disabled={notes.length === 0}
            className="min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs text-slate-200 flex items-center gap-1 shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            復原
          </button>
          <button
            type="button"
            onClick={() => {
              setNotes([]);
              setConnectors([]);
            }}
            disabled={notes.length === 0}
            className="min-h-[40px] px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-xs text-rose-300 flex items-center gap-1 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            清空
          </button>
        </div>

        {/* Brushes & Snap Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {engine === 'sekai' && (
            <div className="flex items-center gap-1 overflow-x-auto">
              {(
                [
                  ['tap', '一般 Tap'],
                  ['critical_tap', '金鍵 Crit'],
                  ['flick', '滑動 Flick'],
                  ['slide', '長條 Slide'],
                  ['trace', '軌跡 Trace'],
                ] as const
              ).map(([b, label]) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBrush(b)}
                  className={`h-9 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    brush === b
                      ? 'bg-teal-500 text-slate-950 font-semibold'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5 ml-auto">
            {engine === 'sekai' && (
              <button
                type="button"
                onClick={() =>
                  setNoteWidth((w) => (w === 0.5 ? 1 : w === 1 ? 1.5 : w === 1.5 ? 2 : 0.5))
                }
                className="h-9 px-2.5 rounded-lg bg-white/5 text-xs font-mono-num text-slate-200 whitespace-nowrap"
              >
                寬度 {noteWidth * 2}/12格
              </button>
            )}
            <button
              type="button"
              onClick={() => setSnapDivisor((d) => (d === 4 ? 8 : d === 8 ? 0 : 4))}
              className="h-9 px-2.5 rounded-lg bg-white/5 text-xs font-mono-num text-slate-200 whitespace-nowrap"
            >
              對齊 {snapDivisor ? `1/${snapDivisor}拍` : '自由'}
            </button>
            <button
              type="button"
              onClick={() =>
                setPlaybackRate((r) => (r === 1 ? 0.75 : r === 0.75 ? 0.5 : 1))
              }
              className="h-9 px-2.5 rounded-lg bg-white/5 text-xs font-mono-num text-slate-200 whitespace-nowrap"
            >
              錄製 {playbackRate}x
            </button>
          </div>
        </div>
      </div>

      {/* Publish to Community Modal */}
      {showPublish && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="my-auto w-full sm:max-w-md max-h-[92dvh] overflow-y-auto bg-[#111521] border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-safe space-y-4">
            <h3 className="font-display text-lg sm:text-xl font-bold text-white">發布自製譜面到社群</h3>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">歌曲名稱</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    className="mt-1 w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">演出者 / 歌手</label>
                  <input
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    maxLength={120}
                    className="mt-1 w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">難度名稱</label>
                  <input
                    type="text"
                    value={diffLabel}
                    onChange={(e) => setDiffLabel(e.target.value)}
                    maxLength={40}
                    className="mt-1 w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">難度等級 / Lv</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value) || 20)}
                    className="mt-1 w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm font-mono-num text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">製譜者暱稱</label>
                  <input
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    maxLength={60}
                    className="mt-1 w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">歌曲 BPM</label>
                  <input
                    type="number"
                    min={20}
                    max={999}
                    value={bpm}
                    onChange={(e) => setBpm(Number(e.target.value) || 120)}
                    className="mt-1 w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm font-mono-num text-white"
                  />
                </div>
              </div>
            </div>

            {notes.length > 2500 && (
              <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                目前共有 {notes.length} 個音符，社群雲端單張譜面上限為 2500 個，將自動保存前 2500 個音符。
              </div>
            )}

            {publishError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                {publishError}
              </div>
            )}

            {publishSuccess && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2.5 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                已成功上傳至社群譜面庫！
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowPublish(false)}
                className="h-12 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-medium"
              >
                取消
              </button>
              <button
                type="button"
                disabled={publishing || publishSuccess}
                onClick={() => void handlePublish()}
                className="h-12 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-semibold flex items-center justify-center gap-2"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    上傳中...
                  </>
                ) : user ? (
                  '確認上傳社群'
                ) : (
                  'Google 登入並上傳'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
