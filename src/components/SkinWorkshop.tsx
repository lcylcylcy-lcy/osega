import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brush,
  Check,
  Circle,
  Coins,
  Eraser,
  Eye,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  PaintBucket,
  Pipette,
  RotateCcw,
  Save,
  Square,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CustomSkinDoc, SkinAssets, SkinBgMode, SkinTargetGame, TaikoSkinColors } from '../types/rhythm';
import { DEFAULT_TAIKO_THEME, SKIN_TARGET_GAME_OPTIONS } from '../utils/skins';

type PartKey =
  | 'tap'
  | 'critical'
  | 'flick'
  | 'slide'
  | 'background'
  | 'osuCircle'
  | 'osuCursor'
  | 'don'
  | 'kat'
  | 'taikoBg';
type PaintTool = 'brush' | 'eraser' | 'fill' | 'line' | 'rect' | 'circle' | 'eyedropper';
type TransformHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface PendingImageTransform {
  src: string;
  img: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
  natW: number;
  natH: number;
}

interface PartMeta {
  key: PartKey;
  label: string;
  hint: string;
  width: number;
  height: number;
  games: SkinTargetGame[];
}

const ALL_PART_SPECS: PartMeta[] = [
  { key: 'tap', label: '一般鍵', hint: '青色標準點擊音符 (透明背景)', width: 256, height: 96, games: ['all', 'sekai'] },
  { key: 'critical', label: '暴擊金鍵', hint: '金色關鍵高分音符', width: 256, height: 96, games: ['all', 'sekai'] },
  { key: 'flick', label: '滑動鍵', hint: '上方預留空間繪製箭頭', width: 256, height: 128, games: ['all', 'sekai'] },
  { key: 'slide', label: '長條頭尾', hint: '長押/滑條頭尾外觀', width: 256, height: 96, games: ['all', 'sekai'] },
  { key: 'osuCircle', label: '圓圈音符', hint: '正圓形 osu! 打擊圈 (透明背景)', width: 256, height: 256, games: ['osu'] },
  { key: 'osuCursor', label: '游標', hint: '置中繪製游標圖案', width: 160, height: 160, games: ['osu'] },
  { key: 'don', label: '咚 (Don)', hint: '太鼓紅面正圓音符 (透明背景)', width: 224, height: 224, games: ['all', 'taiko'] },
  { key: 'kat', label: '咔 (Kat)', hint: '太鼓藍邊正圓音符 (透明背景)', width: 224, height: 224, games: ['all', 'taiko'] },
  { key: 'taikoBg', label: '太鼓舞台', hint: '太鼓下半部專屬舞台背景', width: 480, height: 270, games: ['taiko'] },
  { key: 'background', label: '舞台背景', hint: '16:9 遊玩背景圖', width: 480, height: 270, games: ['all', 'sekai', 'osu'] },
];

const TAIKO_COLOR_PRESETS = [
  {
    name: '神社朱紅',
    don: '#F0462D',
    kat: '#60C9D4',
    headerTop: '#7E1C1C',
    headerBottom: '#581115',
    stageTop: '#1A0708',
    stageMid: '#7C2017',
    stageBottom: '#3B0E0B',
    scorePanelTop: '#F04E2C',
    scorePanelBottom: '#C92519',
  },
  {
    name: '夜櫻粉紫',
    don: '#FB7185',
    kat: '#C084FC',
    headerTop: '#8C2D53',
    headerBottom: '#571A34',
    stageTop: '#240B1A',
    stageMid: '#5E1E42',
    stageBottom: '#2B0D1D',
    scorePanelTop: '#EC4899',
    scorePanelBottom: '#BE185D',
  },
  {
    name: '深海琉璃',
    don: '#FB7185',
    kat: '#2DD4BF',
    headerTop: '#0B4A61',
    headerBottom: '#062C3C',
    stageTop: '#021520',
    stageMid: '#07455E',
    stageBottom: '#052A33',
    scorePanelTop: '#0891B2',
    scorePanelBottom: '#0F766E',
  },
  {
    name: '賽博紫青',
    don: '#F43F5E',
    kat: '#22D3EE',
    headerTop: '#160B36',
    headerBottom: '#08182E',
    stageTop: '#05020F',
    stageMid: '#1C0D42',
    stageBottom: '#052236',
    scorePanelTop: '#7C3AED',
    scorePanelBottom: '#2563EB',
  },
];

const QUICK_SWATCHES = [
  '#14E6D3',
  '#FACC15',
  '#FF3E8A',
  '#10B981',
  '#EF4444',
  '#38BDF8',
  '#A855F7',
  '#FB7185',
  '#FFFFFF',
  '#CBD5E1',
  '#1E293B',
  '#090B10',
];

const COLOR_THEME_PRESETS = [
  {
    name: '青金經典',
    tap: '#14E6D3',
    crit: '#FACC15',
    flick: '#FF3E8A',
    slide: '#10B981',
    judge: '#00E5CC',
  },
  {
    name: '聖誕紅綠',
    tap: '#EF4444',
    crit: '#FBBF24',
    flick: '#38BDF8',
    slide: '#16A34A',
    judge: '#FDE047',
  },
  {
    name: '粉櫻浪漫',
    tap: '#FB7185',
    crit: '#FBBF24',
    flick: '#E879F9',
    slide: '#F472B6',
    judge: '#FDA4AF',
  },
  {
    name: '賽博霓虹',
    tap: '#38BDF8',
    crit: '#FDE047',
    flick: '#C084FC',
    slide: '#22D3EE',
    judge: '#38BDF8',
  },
];

interface SkinWorkshopProps {
  initialSkin?: CustomSkinDoc | null;
  user: User | null;
  onSignIn: () => Promise<boolean | void>;
  onSaveLocal: (skin: CustomSkinDoc) => void;
  onPublishShop: (skin: CustomSkinDoc) => Promise<void>;
  onClose: () => void;
}

function createEmptyColors() {
  return {
    sekai: {
      tapFill: '#14E6D3',
      tapBorder: '#ECFEFF',
      tapGlow: 'rgba(20, 230, 211, 0.55)',
      critFill: '#FACC15',
      critBorder: '#FEF9C3',
      flickFill: '#FF3E8A',
      flickBorder: '#FCE7F3',
      slideFill: '#10B981',
      slideBorder: '#D1FAE5',
      connectorNormal: 'rgba(16, 185, 129, 0.44)',
      connectorCrit: 'rgba(250, 204, 21, 0.44)',
      judgeLine: '#00E5CC',
      laneHighlight: 'rgba(0, 229, 204, 0.25)',
    },
    osu: {
      comboColors: ['#FF4D8D', '#00D4B8', '#FACC15', '#38BDF8'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(15, 23, 42, 0.92)',
    },
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderPartReference(
  ctx: CanvasRenderingContext2D,
  part: PartKey,
  w: number,
  h: number,
  opacity: number
) {
  ctx.clearRect(0, 0, w, h);
  if (opacity <= 0) return;

  ctx.save();
  ctx.globalAlpha = opacity;

  if (part === 'background' || part === 'taikoBg') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, part === 'taikoBg' ? '#4E1510' : '#0f172a');
    grad.addColorStop(1, part === 'taikoBg' ? '#1A0708' : '#1e1b4b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (part === 'taikoBg') {
      // Draw Taiko lane & drum placement guide
      ctx.fillStyle = 'rgba(47, 48, 51, 0.72)';
      ctx.fillRect(0, h * 0.2, w, h * 0.24);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.74, h * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#FDE68A';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('上方軌道 · 下方鼓面位置參考（輸出不保留框線）', w / 2, h * 0.13);
      ctx.restore();
      return;
    }

    const cx = w / 2;
    const topY = h * 0.1;
    const judgeY = h * 0.72;
    const topHalf = w * 0.055;
    const botHalf = w * 0.34;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(cx - topHalf, topY);
    ctx.lineTo(cx - botHalf, judgeY);
    ctx.lineTo(cx + botHalf, judgeY);
    ctx.lineTo(cx + topHalf, topY);
    ctx.closePath();
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = '#00e5cc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - botHalf * 1.15, judgeY);
    ctx.lineTo(cx + botHalf * 1.15, judgeY);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('軌道與判定線參考區（正式輸出不會保留此框線）', cx, h * 0.9);
    ctx.restore();
    return;
  }

  if (part === 'osuCircle' || part === 'don' || part === 'kat') {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.42;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = part === 'don' ? '#F0462D' : part === 'kat' ? '#60C9D4' : '#38BDF8';
    ctx.fill();
    ctx.lineWidth = Math.max(8, r * 0.14);
    ctx.strokeStyle = part === 'osuCircle' ? '#FFFFFF' : '#F8F3E6';
    ctx.stroke();
    if (part === 'don' || part === 'kat') {
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.arc(cx - r * 0.28, cy - r * 0.08, r * 0.1, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.28, cy - r * 0.08, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx - r * 0.12, cy + r * 0.08, r * 0.12, 0.1 * Math.PI, 0.95 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + r * 0.12, cy + r * 0.08, r * 0.12, 0.05 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (part === 'osuCursor') {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.34;
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // SEKAI note reference shapes
  const isFlick = part === 'flick';
  const noteY = isFlick ? h * 0.56 : h * 0.18;
  const noteH = isFlick ? h * 0.34 : h * 0.64;
  const noteX = 16;
  const noteW = w - 32;

  const fillMap: Record<'tap' | 'critical' | 'flick' | 'slide', string> = {
    tap: '#14E6D3',
    critical: '#FACC15',
    flick: '#FF3E8A',
    slide: '#10B981',
  };

  if (isFlick) {
    // Upper arrow guide
    ctx.fillStyle = '#FF3E8A';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w / 2, 10);
    ctx.lineTo(w / 2 + 34, 42);
    ctx.lineTo(w / 2 + 16, 42);
    ctx.lineTo(w / 2 + 16, 60);
    ctx.lineTo(w / 2 - 16, 60);
    ctx.lineTo(w / 2 - 16, 42);
    ctx.lineTo(w / 2 - 34, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  drawRoundedRectPath(ctx, noteX, noteY, noteW, noteH, Math.min(14, noteH * 0.36));
  ctx.fillStyle = fillMap[part];
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Inner highlight band + side bevel ticks
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillRect(noteX + 12, noteY + 6, noteW - 24, noteH * 0.25);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(noteX + 12, noteY + noteH * 0.28, 7, noteH * 0.44);
  ctx.fillRect(noteX + noteW - 19, noteY + noteH * 0.28, 7, noteH * 0.44);

  if (part === 'critical') {
    ctx.beginPath();
    ctx.moveTo(w / 2, noteY + 8);
    ctx.lineTo(w / 2 + 12, noteY + noteH / 2);
    ctx.lineTo(w / 2, noteY + noteH - 8);
    ctx.lineTo(w / 2 - 12, noteY + noteH / 2);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export const SkinWorkshop: React.FC<SkinWorkshopProps> = ({
  initialSkin,
  user,
  onSaveLocal,
  onPublishShop,
  onClose,
}) => {
  const [skinId] = useState<string>(
    () => initialSkin?.id || `skin_${Date.now().toString(36)}`
  );
  const [targetGame, setTargetGame] = useState<SkinTargetGame>(
    initialSkin?.targetGame || 'all'
  );
  const [name, setName] = useState(initialSkin?.name || '我的自繪皮膚');
  const [description, setDescription] = useState(
    initialSkin?.description || '於皮膚工坊手繪製作的原創主題外觀'
  );
  const [price, setPrice] = useState<number>(Math.min(300, initialSkin?.price ?? 60));
  const [bgMode, setBgMode] = useState<SkinBgMode>(initialSkin?.bgMode || 'follow_song');
  const [assets, setAssets] = useState<SkinAssets>(() => ({ ...(initialSkin?.assets || {}) }));
  const [colors, setColors] = useState<{
    sekai: CustomSkinDoc['sekai'];
    osu: CustomSkinDoc['osu'];
    taiko: TaikoSkinColors;
  }>(() =>
    initialSkin
      ? {
          sekai: { ...initialSkin.sekai },
          osu: { ...initialSkin.osu },
          taiko: { ...DEFAULT_TAIKO_THEME, ...(initialSkin.taiko || {}) },
        }
      : { ...createEmptyColors(), taiko: { ...DEFAULT_TAIKO_THEME } }
  );

  const visibleParts = ALL_PART_SPECS.filter((p) => p.games.includes(targetGame));
  const [activePart, setActivePart] = useState<PartKey>(() => {
    const initGame = initialSkin?.targetGame || 'all';
    return initGame === 'osu' ? 'osuCircle' : initGame === 'taiko' ? 'don' : 'tap';
  });
  const [tool, setTool] = useState<PaintTool>('brush');
  const [brushSize, setBrushSize] = useState<number>(8);
  const [color, setColor] = useState<string>('#14E6D3');
  const [refOpacity, setRefOpacity] = useState<number>(0.28);

  const [savingShop, setSavingShop] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImageTransform | null>(null);

  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const refCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<SkinAssets>(assets);
  assetsRef.current = assets;
  const transformDragRef = useRef<{
    handle: TransformHandle;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const shapeSnapshotRef = useRef<ImageData | null>(null);
  const undoStackRef = useRef<Record<PartKey, ImageData[]>>({
    tap: [],
    critical: [],
    flick: [],
    slide: [],
    background: [],
    osuCircle: [],
    osuCursor: [],
    don: [],
    kat: [],
    taikoBg: [],
  });
  const isDrawingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const spec =
    visibleParts.find((p) => p.key === activePart) ||
    visibleParts[0] ||
    ALL_PART_SPECS[0];

  const handleSelectTargetGame = (nextGame: SkinTargetGame) => {
    if (nextGame === targetGame) return;
    if (pendingImport) {
      commitPendingImport(pendingImport);
    } else {
      exportPartToAssets(activePart);
    }
    setTargetGame(nextGame);
    const nextParts = ALL_PART_SPECS.filter((p) => p.games.includes(nextGame));
    if (!nextParts.some((p) => p.key === activePart)) {
      setActivePart(nextParts[0].key);
    }
  };

  const exportPartToAssets = useCallback((part: PartKey): SkinAssets => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return assetsRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return assetsRef.current;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let hasPixel = false;
    for (let i = 3; i < img.data.length; i += 4) {
      if (img.data[i] > 4) {
        hasPixel = true;
        break;
      }
    }
    const nextAssets: SkinAssets = { ...assetsRef.current };
    if (!hasPixel) {
      delete nextAssets[part];
    } else if (part === 'background' || part === 'taikoBg') {
      const webp = canvas.toDataURL('image/webp', 0.72);
      nextAssets[part] =
        webp.startsWith('data:image/webp') && webp.length < 155000
          ? webp
          : canvas.toDataURL('image/jpeg', 0.72);
    } else {
      nextAssets[part] = canvas.toDataURL('image/png');
    }

    assetsRef.current = nextAssets;
    setAssets(nextAssets);
    return nextAssets;
  }, []);

  // Sync draw canvas + ref canvas when switching parts or refOpacity
  useEffect(() => {
    const refCanvas = refCanvasRef.current;
    if (refCanvas) {
      const rCtx = refCanvas.getContext('2d');
      if (rCtx) {
        renderPartReference(rCtx, activePart, spec.width, spec.height, refOpacity);
      }
    }
  }, [activePart, refOpacity, spec.width, spec.height]);

  useEffect(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, spec.width, spec.height);

    const existingUrl = assetsRef.current[activePart];
    if (existingUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, spec.width, spec.height);
        ctx.drawImage(img, 0, 0, spec.width, spec.height);
      };
      img.src = existingUrl;
    }
  }, [activePart, spec.width, spec.height]);

  const commitPendingImport = (target: PendingImageTransform | null = pendingImport): SkinAssets => {
    if (!target) return exportPartToAssets(activePart);
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      pushUndo();
      ctx.drawImage(target.img, target.x, target.y, target.w, target.h);
    }
    setPendingImport(null);
    return exportPartToAssets(activePart);
  };

  const switchPart = (nextPart: PartKey) => {
    if (nextPart === activePart) return;
    if (pendingImport) {
      commitPendingImport(pendingImport);
    } else {
      exportPartToAssets(activePart);
    }
    setActivePart(nextPart);
  };

  const pushUndo = () => {
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const list = undoStackRef.current[activePart];
    list.push(snap);
    if (list.length > 15) list.shift();
  };

  const handleUndo = () => {
    const list = undoStackRef.current[activePart];
    const last = list.pop();
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!last || !canvas || !ctx) return;
    ctx.putImageData(last, 0, 0);
    exportPartToAssets(activePart);
  };

  const handleClearPart = () => {
    setPendingImport(null);
    pushUndo();
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    exportPartToAssets(activePart);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    return { x, y };
  };

  const floodFill = (startX: number, startY: number, fillHex: string) => {
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
    const sy = Math.max(0, Math.min(h - 1, Math.floor(startY)));

    const rNew = parseInt(fillHex.slice(1, 3), 16) || 255;
    const gNew = parseInt(fillHex.slice(3, 5), 16) || 255;
    const bNew = parseInt(fillHex.slice(5, 7), 16) || 255;

    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    const idx0 = (sy * w + sx) * 4;
    const sr = data[idx0];
    const sg = data[idx0 + 1];
    const sb = data[idx0 + 2];
    const sa = data[idx0 + 3];

    if (sa === 255 && sr === rNew && sg === gNew && sb === bNew) return;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    queue[tail++] = sy * w + sx;
    visited[sy * w + sx] = 1;

    const tol = 28;
    const matches = (pixelPos: number) => {
      const i = pixelPos * 4;
      return (
        Math.abs(data[i] - sr) <= tol &&
        Math.abs(data[i + 1] - sg) <= tol &&
        Math.abs(data[i + 2] - sb) <= tol &&
        Math.abs(data[i + 3] - sa) <= tol
      );
    };

    while (head < tail) {
      const pos = queue[head++];
      const pi = pos * 4;
      data[pi] = rNew;
      data[pi + 1] = gNew;
      data[pi + 2] = bNew;
      data[pi + 3] = 255;

      const x = pos % w;
      const y = (pos - x) / w;

      if (x > 0 && !visited[pos - 1] && matches(pos - 1)) {
        visited[pos - 1] = 1;
        queue[tail++] = pos - 1;
      }
      if (x < w - 1 && !visited[pos + 1] && matches(pos + 1)) {
        visited[pos + 1] = 1;
        queue[tail++] = pos + 1;
      }
      if (y > 0 && !visited[pos - w] && matches(pos - w)) {
        visited[pos - w] = 1;
        queue[tail++] = pos - w;
      }
      if (y < h - 1 && !visited[pos + w] && matches(pos + w)) {
        visited[pos + w] = 1;
        queue[tail++] = pos + w;
      }
    }

    ctx.putImageData(imageData, 0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);

    if (tool === 'eyedropper') {
      const px = ctx.getImageData(
        Math.max(0, Math.min(canvas.width - 1, Math.floor(pt.x))),
        Math.max(0, Math.min(canvas.height - 1, Math.floor(pt.y))),
        1,
        1
      ).data;
      if (px[3] > 0) {
        const hex = `#${[px[0], px[1], px[2]]
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')}`;
        setColor(hex);
        setTool('brush');
      }
      return;
    }

    pushUndo();

    if (tool === 'fill') {
      floodFill(pt.x, pt.y, color);
      exportPartToAssets(activePart);
      return;
    }

    isDrawingRef.current = true;
    startPtRef.current = pt;
    lastPtRef.current = pt;

    if (tool === 'line' || tool === 'rect' || tool === 'circle') {
      shapeSnapshotRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    } else {
      ctx.save();
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const pt = getCanvasPoint(e);

    if (tool === 'brush' || tool === 'eraser') {
      ctx.save();
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      lastPtRef.current = pt;
    } else if (shapeSnapshotRef.current) {
      ctx.putImageData(shapeSnapshotRef.current, 0, 0);
      ctx.save();
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, brushSize * 0.6);
      ctx.lineCap = 'round';
      const sx = startPtRef.current.x;
      const sy = startPtRef.current.y;
      if (tool === 'line') {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else if (tool === 'rect') {
        const x = Math.min(sx, pt.x);
        const y = Math.min(sy, pt.y);
        const rw = Math.abs(pt.x - sx);
        const rh = Math.abs(pt.y - sy);
        drawRoundedRectPath(ctx, x, y, rw, rh, Math.min(12, Math.min(rw, rh) * 0.25));
        ctx.fill();
      } else if (tool === 'circle') {
        const rx = Math.abs(pt.x - sx) / 2;
        const ry = Math.abs(pt.y - sy) / 2;
        const cx = (sx + pt.x) / 2;
        const cy = (sy + pt.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    shapeSnapshotRef.current = null;
    exportPartToAssets(activePart);
  };

  const handleImportImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        if (pendingImport) {
          commitPendingImport(pendingImport);
        }
        const cw = spec.width;
        const ch = spec.height;
        const natW = Math.max(1, img.width);
        const natH = Math.max(1, img.height);
        let dw = cw;
        let dh = ch;
        if (activePart === 'background' || activePart === 'taikoBg') {
          const scale = Math.max(cw / natW, ch / natH);
          dw = natW * scale;
          dh = natH * scale;
          setBgMode('custom');
        } else {
          const pad = 8;
          const availW = Math.max(20, cw - pad * 2);
          const availH = Math.max(20, ch - pad * 2);
          const scale = Math.min(availW / natW, availH / natH);
          dw = natW * scale;
          dh = natH * scale;
        }
        setPendingImport({
          src: dataUrl,
          img,
          x: (cw - dw) / 2,
          y: (ch - dh) / 2,
          w: dw,
          h: dh,
          natW,
          natH,
        });
        setStatusMsg({
          type: 'ok',
          text: '圖片已匯入！拖曳邊框或角落即可自由拉長、縮短與變形，完成後點「確認貼上」',
        });
      };
      img.onerror = () => {
        setStatusMsg({ type: 'err', text: '無法讀取所選圖片檔案，請改用 PNG / JPG / WebP 格式' });
      };
      img.src = dataUrl;
    };
    reader.onerror = () => {
      setStatusMsg({ type: 'err', text: '讀取圖片檔案失敗' });
    };
    reader.readAsDataURL(file);
  };

  const startTransformDrag = (
    e: React.PointerEvent<HTMLElement>,
    handle: TransformHandle
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!pendingImport) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    transformDragRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pendingImport.x,
      origY: pendingImport.y,
      origW: pendingImport.w,
      origH: pendingImport.h,
    };
  };

  const handleTransformPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = transformDragRef.current;
    const box = canvasBoxRef.current;
    if (!drag || !box) return;

    const rect = box.getBoundingClientRect();
    const dx = ((e.clientX - drag.startClientX) / Math.max(1, rect.width)) * spec.width;
    const dy = ((e.clientY - drag.startClientY) / Math.max(1, rect.height)) * spec.height;
    const minSz = 12;

    let nextX = drag.origX;
    let nextY = drag.origY;
    let nextW = drag.origW;
    let nextH = drag.origH;

    if (drag.handle === 'move') {
      nextX = drag.origX + dx;
      nextY = drag.origY + dy;
    } else {
      if (drag.handle.includes('w')) {
        nextW = Math.max(minSz, drag.origW - dx);
        nextX = drag.origX + drag.origW - nextW;
      } else if (drag.handle.includes('e')) {
        nextW = Math.max(minSz, drag.origW + dx);
      }

      if (drag.handle.includes('n')) {
        nextH = Math.max(minSz, drag.origH - dy);
        nextY = drag.origY + drag.origH - nextH;
      } else if (drag.handle.includes('s')) {
        nextH = Math.max(minSz, drag.origH + dy);
      }
    }

    setPendingImport((prev) =>
      prev ? { ...prev, x: nextX, y: nextY, w: nextW, h: nextH } : null
    );
  };

  const handleTransformPointerUp = () => {
    transformDragRef.current = null;
  };

  const resetPendingRatio = () => {
    setPendingImport((prev) => {
      if (!prev) return null;
      const scale =
        activePart === 'background' || activePart === 'taikoBg'
          ? Math.max(spec.width / prev.natW, spec.height / prev.natH)
          : Math.min((spec.width - 16) / prev.natW, (spec.height - 16) / prev.natH);
      const dw = prev.natW * scale;
      const dh = prev.natH * scale;
      return {
        ...prev,
        x: (spec.width - dw) / 2,
        y: (spec.height - dh) / 2,
        w: dw,
        h: dh,
      };
    });
  };

  const stretchPendingToCanvas = () => {
    setPendingImport((prev) =>
      prev ? { ...prev, x: 0, y: 0, w: spec.width, h: spec.height } : null
    );
  };

  const buildSkinDoc = (): CustomSkinDoc => {
    const latestAssets = pendingImport
      ? commitPendingImport(pendingImport)
      : exportPartToAssets(activePart);
    return {
      id: skinId,
      name: name.trim() || '我的自繪皮膚',
      description: description.trim() || '於皮膚工坊手繪製作的原創皮膚',
      price: Math.max(0, Math.min(300, Math.round(price || 0))),
      targetGame,
      authorId: user?.uid || 'guest_local',
      authorName: user?.displayName || '匿名創作者',
      themeStyle: 'custom',
      bgMode,
      assets: latestAssets,
      sekai: {
        ...colors.sekai,
        tapGlow: `${colors.sekai.tapFill}88`,
        connectorNormal: `${colors.sekai.slideFill}70`,
        connectorCrit: `${colors.sekai.critFill}70`,
        laneHighlight: `${colors.sekai.judgeLine}40`,
      },
      osu: {
        ...colors.osu,
        comboColors:
          colors.osu.comboColors?.length > 0
            ? colors.osu.comboColors
            : [
                colors.sekai.flickFill,
                colors.sekai.tapFill,
                colors.sekai.critFill,
                colors.sekai.slideFill,
              ],
      },
      taiko: {
        ...colors.taiko,
      },
      purchasesCount: initialSkin?.purchasesCount || 0,
      isPublic: true,
    };
  };

  const handleSave = () => {
    const doc = buildSkinDoc();
    onSaveLocal(doc);
    setStatusMsg({ type: 'ok', text: '已儲存並套用到我的皮膚！' });
  };

  const handlePublish = async () => {
    setStatusMsg(null);
    const doc = buildSkinDoc();
    try {
      setSavingShop(true);
      await onPublishShop(doc);
      setStatusMsg({ type: 'ok', text: '已公開上架至商店（無需登入），其他玩家現在可以使用！' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingShop(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#080A10] text-slate-100 flex flex-col overflow-hidden">
      {/* Header */}
      <header className="h-14 border-b border-white/10 bg-[#0D1018] px-3 sm:px-5 flex items-center justify-between gap-3 shrink-0 px-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              皮膚工坊 · 小畫家手繪創作
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSave}
            className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            儲存並套用
          </button>
          <button
            type="button"
            disabled={savingShop}
            onClick={() => void handlePublish()}
            className="h-10 px-3.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            {savingShop ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UploadCloud className="w-3.5 h-3.5" />
            )}
            上架到商店
          </button>
        </div>
      </header>

      {/* Main Responsive Editor Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 px-safe pb-safe">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 items-start">
          {/* LEFT: Part Selector + Paint Toolbar + Canvas */}
          <div className="space-y-3.5">
            {/* Target Game Version Selector */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300 pl-2">製作目標遊戲</span>
              <div className="ios-segmented flex items-center">
                {SKIN_TARGET_GAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectTargetGame(opt.id)}
                    className={`ios-segment-btn px-3 h-[30px] text-[12px] whitespace-nowrap ${
                      targetGame === opt.id ? 'ios-segment-btn-active' : ''
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Component Tabs for selected game */}
            <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#111521] border border-white/10 rounded-2xl">
              {visibleParts.map((p) => {
                const active = activePart === p.key;
                const hasCustom = Boolean(assets[p.key]);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => switchPart(p.key)}
                    className={`flex-1 min-w-[82px] h-10 px-2.5 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      active
                        ? 'bg-teal-500 text-slate-950'
                        : 'bg-white/[0.03] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span>{p.label}</span>
                    {hasCustom && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          active ? 'bg-slate-950' : 'bg-teal-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* MS Paint Tool Ribbon */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['brush', Brush, '畫筆'],
                      ['eraser', Eraser, '橡皮擦'],
                      ['fill', PaintBucket, '填滿'],
                      ['line', Minus, '直線'],
                      ['rect', Square, '方框'],
                      ['circle', Circle, '圓形'],
                      ['eyedropper', Pipette, '吸色'],
                    ] as const
                  ).map(([id, Icon, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTool(id)}
                      title={label}
                      className={`h-10 px-2.5 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                        tool === id
                          ? 'bg-teal-500/25 border border-teal-400 text-teal-200'
                          : 'bg-white/5 border border-transparent text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImportImage}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="h-10 px-3 rounded-xl bg-pink-500/20 border border-pink-400/40 hover:bg-pink-500/30 text-xs font-semibold text-pink-200 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    匯入圖片
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="h-10 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap"
                    title="復原上一步"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    復原
                  </button>
                  <button
                    type="button"
                    onClick={handleClearPart}
                    className="h-10 px-2.5 rounded-xl bg-white/5 hover:bg-rose-500/20 text-xs text-slate-300 hover:text-rose-300 flex items-center gap-1 whitespace-nowrap"
                    title="清空此部件"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    清空
                  </button>
                </div>
              </div>

              {/* Colors, Brush Size & Reference Opacity */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="relative flex items-center gap-1.5 bg-white/5 border border-white/15 rounded-xl px-2 h-9 cursor-pointer">
                    <span
                      className="w-5 h-5 rounded-md border border-white/30"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-[11px] font-mono-num text-slate-300">{color}</span>
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                  {QUICK_SWATCHES.map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() => {
                        setColor(sw);
                        if (tool === 'eraser') setTool('brush');
                      }}
                      className={`w-7 h-7 rounded-lg border transition-transform ${
                        color.toLowerCase() === sw.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/20'
                      }`}
                      style={{ backgroundColor: sw }}
                      aria-label={`顏色 ${sw}`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">粗細</span>
                  {[2, 6, 12, 22].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBrushSize(sz)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                        brushSize === sz
                          ? 'bg-teal-500/20 border-teal-400'
                          : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <span
                        className="rounded-full bg-white"
                        style={{
                          width: Math.max(3, Math.min(18, sz * 0.7)),
                          height: Math.max(3, Math.min(18, sz * 0.7)),
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Faint Reference Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-teal-400" />
                  {spec.hint}
                </span>
                <div className="flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-slate-400">原版參考底圖：</span>
                  {(
                    [
                      [0, '關閉'],
                      [0.25, '淡淡'],
                      [0.48, '清晰'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setRefOpacity(val)}
                      className={`h-7 px-2 rounded-lg text-[11px] font-medium ${
                        Math.abs(refOpacity - val) < 0.05
                          ? 'bg-teal-500 text-slate-950 font-bold'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Layered Paint Canvas Box */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-4 flex flex-col items-center justify-center gap-3">
              {pendingImport && (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 bg-pink-500/10 border border-pink-400/35 rounded-xl px-3 py-2">
                  <div className="text-xs text-pink-200 font-medium">
                    自由變形模式（可拖曳四邊拉長縮短 / 四角縮放）·{' '}
                    <span className="font-mono-num">
                      {Math.round(pendingImport.w)} × {Math.round(pendingImport.h)} px
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={resetPendingRatio}
                      className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white whitespace-nowrap"
                    >
                      原比例
                    </button>
                    <button
                      type="button"
                      onClick={stretchPendingToCanvas}
                      className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white flex items-center gap-1 whitespace-nowrap"
                    >
                      <Maximize2 className="w-3 h-3" />
                      拉滿畫布
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImport(null)}
                      className="h-8 px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-[11px] font-medium text-rose-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <X className="w-3 h-3" />
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        commitPendingImport(pendingImport);
                        setStatusMsg({ type: 'ok', text: '已將變形圖片貼上畫布，可繼續繪製疊加！' });
                      }}
                      className="h-8 px-3 rounded-lg bg-teal-500 hover:bg-teal-400 text-[11px] font-bold text-slate-950 flex items-center gap-1 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      確認貼上
                    </button>
                  </div>
                </div>
              )}

              <div
                ref={canvasBoxRef}
                className="relative w-full select-none"
                style={{
                  maxWidth:
                    activePart === 'background' || activePart === 'taikoBg'
                      ? '560px'
                      : activePart === 'osuCircle' || activePart === 'osuCursor' || activePart === 'don' || activePart === 'kat'
                        ? '320px'
                        : '460px',
                  aspectRatio: `${spec.width} / ${spec.height}`,
                }}
              >
                <div
                  className="relative w-full h-full overflow-hidden rounded-xl border border-white/20 shadow-inner"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #1b2234 25%, transparent 25%), linear-gradient(-45deg, #1b2234 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b2234 75%), linear-gradient(-45deg, transparent 75%, #1b2234 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                    backgroundColor: '#0e1320',
                  }}
                >
                  <canvas
                    ref={refCanvasRef}
                    width={spec.width}
                    height={spec.height}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  />
                  <canvas
                    ref={drawCanvasRef}
                    width={spec.width}
                    height={spec.height}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="relative w-full h-full touch-none cursor-crosshair block"
                  />

                  {pendingImport && (
                    <img
                      src={pendingImport.src}
                      alt="匯入變形預覽"
                      draggable={false}
                      className="absolute object-fill pointer-events-none select-none"
                      style={{
                        left: `${(pendingImport.x / spec.width) * 100}%`,
                        top: `${(pendingImport.y / spec.height) * 100}%`,
                        width: `${(pendingImport.w / spec.width) * 100}%`,
                        height: `${(pendingImport.h / spec.height) * 100}%`,
                        maxWidth: 'none',
                      }}
                    />
                  )}
                </div>

                {pendingImport && (
                  <div
                    className="absolute border-2 border-dashed border-teal-300 touch-none cursor-move z-10"
                    style={{
                      left: `${(pendingImport.x / spec.width) * 100}%`,
                      top: `${(pendingImport.y / spec.height) * 100}%`,
                      width: `${(pendingImport.w / spec.width) * 100}%`,
                      height: `${(pendingImport.h / spec.height) * 100}%`,
                    }}
                    onPointerDown={(e) => startTransformDrag(e, 'move')}
                    onPointerMove={handleTransformPointerMove}
                    onPointerUp={handleTransformPointerUp}
                    onPointerCancel={handleTransformPointerUp}
                  >
                    {(
                      [
                        ['nw', 'top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize w-4 h-4 rounded-full'],
                        ['n', 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize w-7 h-3 rounded-full'],
                        ['ne', 'top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize w-4 h-4 rounded-full'],
                        ['e', 'top-1/2 right-0 translate-x-1/2 -translate-y-1/2 cursor-ew-resize w-3 h-7 rounded-full'],
                        ['se', 'bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize w-4 h-4 rounded-full'],
                        ['s', 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize w-7 h-3 rounded-full'],
                        ['sw', 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize w-4 h-4 rounded-full'],
                        ['w', 'top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize w-3 h-7 rounded-full'],
                      ] as const
                    ).map(([handle, posCls]) => (
                      <div
                        key={handle}
                        onPointerDown={(e) => startTransformDrag(e, handle)}
                        onPointerMove={handleTransformPointerMove}
                        onPointerUp={handleTransformPointerUp}
                        onPointerCancel={handleTransformPointerUp}
                        className={`absolute ${posCls} bg-teal-300 border-2 border-slate-950 shadow-md touch-none`}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="text-[11px] font-mono-num text-slate-500">
                畫布解析度：{spec.width} × {spec.height}px · 支援觸控 / 滑鼠手繪與匯入圖片自由變形貼合
              </div>
            </div>
          </div>

          {/* RIGHT: Preview + Background Mode + Colors + Publish Form */}
          <div className="space-y-4">
            {/* Live Stage Preview (adapts to selected targetGame!) */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-white">
                {targetGame === 'taiko'
                  ? '太鼓即時實戰預覽'
                  : targetGame === 'osu'
                    ? 'osu! 即時實戰預覽'
                    : '即時實戰效果預覽'}
              </div>

              {targetGame === 'taiko' ? (
                <div
                  className="relative h-44 rounded-xl overflow-hidden border border-white/10 flex flex-col justify-between"
                  style={{
                    background: `linear-gradient(180deg, ${colors.taiko.headerTop} 0%, ${colors.taiko.stageMid} 60%, ${colors.taiko.stageBottom} 100%)`,
                  }}
                >
                  {assets.taikoBg && (
                    <img
                      src={assets.taikoBg}
                      alt="太鼓舞台"
                      className="absolute inset-0 w-full h-full object-cover opacity-55"
                    />
                  )}
                  <div
                    className="relative mt-6 h-12 w-full flex items-center px-3 gap-3 border-y-2 border-black"
                    style={{ backgroundColor: colors.taiko.laneBg }}
                  >
                    <div
                      className="w-8 h-8 rounded-full border-2 border-[#F8F3E6] flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ backgroundColor: colors.taiko.donColor }}
                    >
                      {assets.don ? (
                        <img src={assets.don} alt="don" className="w-full h-full object-contain" />
                      ) : (
                        <span className="text-[10px] font-black text-black">ω</span>
                      )}
                    </div>
                    <div
                      className="w-8 h-8 rounded-full border-2 border-[#F8F3E6] flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ backgroundColor: colors.taiko.katColor }}
                    >
                      {assets.kat ? (
                        <img src={assets.kat} alt="kat" className="w-full h-full object-contain" />
                      ) : (
                        <span className="text-[10px] font-black text-black">ω</span>
                      )}
                    </div>
                    <div
                      className="w-10 h-10 rounded-full border-2 border-amber-200 flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ backgroundColor: colors.taiko.donColor }}
                    >
                      {assets.don ? (
                        <img src={assets.don} alt="big don" className="w-full h-full object-contain" />
                      ) : (
                        <span className="text-xs font-black text-black">ω</span>
                      )}
                    </div>
                  </div>
                  {/* Miniature realistic drum (text-free) */}
                  <div className="relative mx-auto mb-2 w-20 h-20 rounded-full border-4 border-amber-700 bg-gradient-to-br from-[#F8F2E2] to-[#C8A878] shadow-xl flex items-center justify-center">
                    <div className="w-14 h-14 rounded-full border border-black/15 bg-gradient-to-br from-[#FFFDF5] to-[#DFCAA1]" />
                  </div>
                </div>
              ) : targetGame === 'osu' ? (
                <div className="relative h-40 rounded-xl overflow-hidden border border-white/10 bg-[#090b16] flex items-center justify-center gap-4">
                  {bgMode === 'custom' && assets.background && (
                    <img
                      src={assets.background}
                      alt="自訂背景"
                      className="absolute inset-0 w-full h-full object-cover opacity-55"
                    />
                  )}
                  {(colors.osu.comboColors || ['#38BDF8', '#C084FC', '#FACC15']).slice(0, 3).map((cc, i) => (
                    <div
                      key={i}
                      className="relative w-12 h-12 rounded-full border-4 border-white shadow-lg flex items-center justify-center font-black text-white text-sm overflow-hidden"
                      style={{ backgroundColor: cc }}
                    >
                      {assets.osuCircle ? (
                        <img src={assets.osuCircle} alt="osu" className="w-full h-full object-contain" />
                      ) : (
                        i + 1
                      )}
                    </div>
                  ))}
                  {assets.osuCursor && (
                    <img
                      src={assets.osuCursor}
                      alt="cursor"
                      className="absolute right-4 bottom-4 w-8 h-8 object-contain drop-shadow"
                    />
                  )}
                </div>
              ) : (
                <div className="relative h-40 rounded-xl overflow-hidden border border-white/10 bg-[#090b16] flex items-center justify-center">
                  {bgMode === 'custom' && assets.background ? (
                    <img
                      src={assets.background}
                      alt="自訂背景"
                      className="absolute inset-0 w-full h-full object-cover opacity-55"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-b from-slate-900 via-indigo-950/60 to-slate-950 flex items-center justify-center text-[11px] text-slate-500">
                      {bgMode === 'follow_song' ? '遊玩時顯示歌曲封面背景' : '尚未繪製/匯入背景圖'}
                    </div>
                  )}
                  <div
                    className="relative w-56 h-36 flex flex-col justify-between py-3 px-4"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(14,19,32,0.55) 0%, rgba(14,19,32,0.86) 100%)',
                      clipPath: 'polygon(22% 0%, 78% 0%, 100% 100%, 0% 100%)',
                    }}
                  >
                    <div className="grid grid-cols-3 gap-2 items-center mt-2">
                      <PreviewPart imgUrl={assets.tap} fallbackColor={colors.sekai.tapFill} label="TAP" />
                      <PreviewPart imgUrl={assets.critical} fallbackColor={colors.sekai.critFill} label="CRIT" />
                      <PreviewPart imgUrl={assets.flick} fallbackColor={colors.sekai.flickFill} label="FLICK" />
                    </div>
                    <div className="flex justify-center">
                      <PreviewPart imgUrl={assets.slide} fallbackColor={colors.sekai.slideFill} label="SLIDE" />
                    </div>
                    <div
                      className="h-1 w-full rounded-full"
                      style={{ backgroundColor: colors.sekai.judgeLine }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Background Mode & Game-Specific Palette */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-4 space-y-3">
              {targetGame !== 'taiko' && (
                <>
                  <div className="text-xs font-semibold text-white">舞台背景模式</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBgMode('follow_song')}
                      className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                        bgMode === 'follow_song'
                          ? 'bg-teal-500/20 border-teal-400 text-teal-200'
                          : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      跟隨歌曲封面
                    </button>
                    <button
                      type="button"
                      onClick={() => setBgMode('custom')}
                      className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                        bgMode === 'custom'
                          ? 'bg-pink-500/20 border-pink-400 text-pink-200'
                          : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      使用自訂背景
                    </button>
                  </div>
                </>
              )}

              {targetGame === 'taiko' ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-white">太鼓專屬配色主題</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TAIKO_COLOR_PRESETS.map((pr) => (
                      <button
                        key={pr.name}
                        type="button"
                        onClick={() =>
                          setColors((prev) => ({
                            ...prev,
                            taiko: {
                              ...prev.taiko,
                              donColor: pr.don,
                              katColor: pr.kat,
                              headerTop: pr.headerTop,
                              headerBottom: pr.headerBottom,
                              stageTop: pr.stageTop,
                              stageMid: pr.stageMid,
                              stageBottom: pr.stageBottom,
                              scorePanelTop: pr.scorePanelTop,
                              scorePanelBottom: pr.scorePanelBottom,
                            },
                          }))
                        }
                        className="h-9 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-slate-200 flex items-center justify-between"
                      >
                        <span>{pr.name}</span>
                        <span className="flex gap-1">
                          <span className="w-3 h-3 rounded-full" style={{ background: pr.don }} />
                          <span className="w-3 h-3 rounded-full" style={{ background: pr.kat }} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="pt-2 border-t border-white/10 space-y-2">
                  <div className="text-xs font-semibold text-white">
                    {targetGame === 'osu' ? 'Combo 圓圈配色' : '判定線 / 音符輔助配色'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COLOR_THEME_PRESETS.map((pr) => (
                      <button
                        key={pr.name}
                        type="button"
                        onClick={() =>
                          setColors((prev) => ({
                            ...prev,
                            sekai: {
                              ...prev.sekai,
                              tapFill: pr.tap,
                              critFill: pr.crit,
                              flickFill: pr.flick,
                              slideFill: pr.slide,
                              judgeLine: pr.judge,
                            },
                            osu: {
                              ...prev.osu,
                              comboColors: [pr.flick, pr.tap, pr.crit, pr.slide],
                            },
                          }))
                        }
                        className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-slate-200 flex items-center justify-between"
                      >
                        <span>{pr.name}</span>
                        <span className="flex gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: pr.tap }} />
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: pr.crit }} />
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: pr.flick }} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Skin Info & Shop Price */}
            <div className="bg-[#111521] border border-white/10 rounded-2xl p-4 space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">皮膚名稱</label>
                <input
                  type="text"
                  maxLength={50}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090B10] border border-white/10 text-sm text-white focus:outline-none focus:border-teal-400/60"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">設計簡介</label>
                <input
                  type="text"
                  maxLength={120}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090B10] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400/60"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-amber-400" />
                    商店售價（金幣）
                  </span>
                  <span className="font-mono-num font-bold text-amber-300">
                    {price === 0 ? '免費分享' : `${price} 金幣`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={300}
                  step={10}
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="text-[11px] text-teal-300/80 text-center bg-teal-500/10 border border-teal-400/20 rounded-xl px-3 py-1.5">
                無需登入即可直接公開上架至對應遊戲市集
              </div>

              {statusMsg && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs ${
                    statusMsg.type === 'ok'
                      ? 'bg-teal-500/15 border border-teal-400/30 text-teal-200'
                      : 'bg-rose-500/15 border border-rose-400/30 text-rose-200'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const PreviewPart: React.FC<{
  imgUrl?: string;
  fallbackColor: string;
  label: string;
}> = ({ imgUrl, fallbackColor, label }) => {
  if (imgUrl) {
    return (
      <img
        src={imgUrl}
        alt={label}
        className="w-14 h-7 object-contain drop-shadow mx-auto"
      />
    );
  }
  return (
    <div
      className="w-14 h-5 rounded-md border-2 border-white/85 mx-auto shadow-sm"
      style={{ backgroundColor: fallbackColor }}
    />
  );
};
