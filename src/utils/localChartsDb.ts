import type { LocalChartRecord } from '../types/rhythm';

const DB_NAME = 'osega_local_library_v1';
const DB_VERSION = 1;
const CHARTS_STORE = 'charts';
const AUDIO_STORE = 'audio_blobs';

interface StoredAudioBlob {
  audioKey: string;
  mimeType: string;
  arrayBuffer: ArrayBuffer;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('目前瀏覽器不支援本機 IndexedDB 儲存'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CHARTS_STORE)) {
        db.createObjectStore(CHARTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE, { keyPath: 'audioKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('無法開啟本機譜面資料庫'));
  });
}

export async function saveLocalAudioBlob(
  audioKey: string,
  arrayBuffer: ArrayBuffer,
  mimeType = 'audio/mpeg'
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).put({
      audioKey,
      mimeType,
      arrayBuffer: arrayBuffer.slice(0),
      updatedAt: Date.now(),
    } satisfies StoredAudioBlob);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('儲存本機音訊失敗'));
  });
}

export async function loadLocalAudioBlob(audioKey: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readonly');
    const req = tx.objectStore(AUDIO_STORE).get(audioKey);
    req.onsuccess = () => {
      const rec = req.result as StoredAudioBlob | undefined;
      resolve(rec?.arrayBuffer ? rec.arrayBuffer.slice(0) : null);
    };
    req.onerror = () => reject(req.error || new Error('讀取本機音訊失敗'));
  });
}

export async function saveLocalChartRecord(record: LocalChartRecord): Promise<void> {
  return saveLocalChartRecords([record]);
}

export async function saveLocalChartRecords(records: LocalChartRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CHARTS_STORE, 'readwrite');
    const store = tx.objectStore(CHARTS_STORE);
    for (const r of records) {
      store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('儲存本機譜面失敗'));
  });
}

export async function listLocalChartRecords(): Promise<LocalChartRecord[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARTS_STORE, 'readonly');
      const req = tx.objectStore(CHARTS_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as LocalChartRecord[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('讀取本機譜面列表失敗'));
    });
  } catch {
    return [];
  }
}

export async function deleteLocalChartRecord(id: string): Promise<void> {
  const db = await openDb();
  const remaining = await listLocalChartRecords();
  const target = remaining.find((r) => r.id === id);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CHARTS_STORE, 'readwrite');
    tx.objectStore(CHARTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('刪除本機譜面失敗'));
  });

  if (target?.audioKey) {
    const stillUsed = remaining.some((r) => r.id !== id && r.audioKey === target.audioKey);
    if (!stillUsed) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(AUDIO_STORE, 'readwrite');
        tx.objectStore(AUDIO_STORE).delete(target.audioKey!);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  }
}

export async function deleteLocalSongGroup(songKey: string): Promise<void> {
  const all = await listLocalChartRecords();
  const toDelete = all.filter((r) => r.songKey === songKey);
  if (toDelete.length === 0) return;
  const db = await openDb();
  const audioKeysToCheck = new Set(toDelete.map((r) => r.audioKey).filter(Boolean) as string[]);

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CHARTS_STORE, 'readwrite');
    const store = tx.objectStore(CHARTS_STORE);
    for (const r of toDelete) {
      store.delete(r.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('刪除本機曲目失敗'));
  });

  const survivors = all.filter((r) => r.songKey !== songKey);
  for (const aKey of audioKeysToCheck) {
    if (!survivors.some((r) => r.audioKey === aKey)) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(AUDIO_STORE, 'readwrite');
        tx.objectStore(AUDIO_STORE).delete(aKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  }
}

export async function blobToPersistableDataUrl(blob: Blob, maxSide = 640): Promise<string> {
  try {
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('圖片載入失敗'));
        el.src = objUrl;
      });
      const scale = Math.min(1, maxSide / Math.max(1, img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', 0.84);
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return '';
  }
}

/** Encode an AudioBuffer into compact PCM WAV so any edited/Untitled/auto song can be persisted locally. */
export function encodeAudioBufferToWavBuffer(audioBuffer: AudioBuffer): ArrayBuffer {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels || 1);
  const sampleRate = audioBuffer.sampleRate || 44100;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i] || 0));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i] || 0));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}
