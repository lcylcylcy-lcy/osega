import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  type FirestoreSettings,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { CommunityChartDoc, CustomSkinDoc } from './types/rhythm';
import { FREE_STARTER_SKIN_IDS } from './utils/skins';

const app = initializeApp(firebaseConfig);
const firestoreSettings: FirestoreSettings & { useFetchStreams?: boolean } = {
  experimentalAutoDetectLongPolling: true,
  useFetchStreams: false,
};
export const db = initializeFirestore(
  app,
  firestoreSettings,
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export async function signInWithGoogleSafe(
  authInstance: Auth = auth,
  provider: GoogleAuthProvider = googleProvider
): Promise<User | null> {
  try {
    const res = await signInWithPopup(authInstance, provider);
    return res.user;
  } catch (err) {
    const code = (err as { code?: string } | undefined)?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return null;
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('瀏覽器封鎖了 Google 登入彈窗，請允許彈出視窗後再試一次');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error('目前網域尚未加入 Firebase 授權名單，仍可離線在本機創作與遊玩');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('網路連線異常，暫時無法完成 Google 登入');
    }
    throw new Error(err instanceof Error ? err.message : 'Google 登入失敗，請稍後再試');
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const rawMsg = error instanceof Error ? error.message : String(error);
  const errCode = (error as { code?: string } | undefined)?.code || '';
  const errInfo: FirestoreErrorInfo = {
    error: rawMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore Error:', errInfo);

  if (
    errCode === 'permission-denied' ||
    /Missing or insufficient permissions/i.test(rawMsg)
  ) {
    if (path?.startsWith('community_skins')) {
      throw new Error(
        '商店雲端規則權限尚未開放，此皮膚已為您自動儲存在本機「我的皮膚」中，可立即套用遊玩'
      );
    }
    throw new Error('雲端存取權限不足，請確認已登入 Google 帳號或稍後再試');
  }

  if (errCode === 'unavailable' || /offline|network/i.test(rawMsg)) {
    throw new Error('目前無法連線至雲端資料庫，已切換為本機模式');
  }

  throw new Error(rawMsg || '雲端資料操作失敗，請稍後再試');
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore unreachable from current network; running in offline/local mode.');
    }
  }
}
void testConnection();

export async function ensureCreatorProfile(uid: string, displayName: string): Promise<void> {
  const safeName = (displayName || 'RhythmCreator').trim().slice(0, 60) || 'RhythmCreator';
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: safeName,
        coins: 150,
        ownedSkinIds: [...FREE_STARTER_SKIN_IDS],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export interface UserWalletData {
  coins: number;
  ownedSkinIds: string[];
}

export async function loadUserWallet(uid: string): Promise<UserWalletData | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as { coins?: number; ownedSkinIds?: string[] };
    const ownedSet = new Set<string>([
      ...FREE_STARTER_SKIN_IDS,
      ...(Array.isArray(data.ownedSkinIds) ? data.ownedSkinIds.filter((s) => typeof s === 'string') : []),
    ]);
    return {
      coins: typeof data.coins === 'number' && data.coins >= 0 ? Math.round(data.coins) : 150,
      ownedSkinIds: Array.from(ownedSet),
    };
  } catch (error) {
    console.warn('Could not load user wallet:', error);
    return null;
  }
}

export async function saveUserWallet(
  uid: string,
  displayName: string,
  wallet: UserWalletData
): Promise<void> {
  const path = `users/${uid}`;
  const safeName = (displayName || 'Player').trim().slice(0, 60) || 'Player';
  const clampedCoins = Math.max(0, Math.min(9999999, Math.round(wallet.coins)));
  const safeOwned = Array.from(
    new Set([...FREE_STARTER_SKIN_IDS, ...wallet.ownedSkinIds])
  ).slice(0, 200);

  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: safeName,
        coins: clampedCoins,
        ownedSkinIds: safeOwned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        coins: clampedCoins,
        ownedSkinIds: safeOwned,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCommunityCharts(maxCount = 40): Promise<CommunityChartDoc[]> {
  const path = 'community_charts';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    const list: CommunityChartDoc[] = [];
    snap.forEach((docSnap) => {
      list.push(docSnap.data() as CommunityChartDoc);
    });
    // Sort newest first client-side
    list.sort((a, b) => {
      const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
      const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
      return tb - ta;
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function publishCommunityChart(
  payload: Omit<CommunityChartDoc, 'createdAt' | 'updatedAt' | 'playsCount' | 'likesCount'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('請先登入 Google 帳號才能上傳譜面至社群');

  const chartId = payload.chartId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `community_charts/${chartId}`;

  // Programmatic boundary clamp matching firebase-blueprint.json & firestore.rules
  const sanitized = {
    chartId,
    authorId: uid,
    authorName: (payload.authorName || 'Player').trim().slice(0, 60) || 'Player',
    engine: payload.engine === 'osu' ? 'osu' : 'sekai',
    title: payload.title.trim().slice(0, 120) || 'Untitled Chart',
    artist: payload.artist.trim().slice(0, 120) || 'Unknown Artist',
    difficultyLabel: payload.difficultyLabel.trim().slice(0, 40) || 'CUSTOM',
    rating: Math.max(1, Math.min(99, Math.round(payload.rating || 20))),
    bpm: Math.max(20, Math.min(999, Math.round(payload.bpm || 120))),
    coverUrl: (payload.coverUrl || '').slice(0, 512),
    audioSourceType: payload.audioSourceType,
    audioSourceUrl: payload.audioSourceUrl.slice(0, 512),
    ...(payload.osuSetId ? { osuSetId: String(payload.osuSetId).slice(0, 32) } : {}),
    ...(payload.osuAudioFilename
      ? { osuAudioFilename: payload.osuAudioFilename.slice(0, 200) }
      : {}),
    notes: payload.notes.slice(0, 2500),
    connectors: payload.connectors.slice(0, 800),
    durationMs: Math.max(1000, Math.min(1200000, Math.round(payload.durationMs || 60000))),
    playsCount: 0,
    likesCount: 0,
    isPublic: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await ensureCreatorProfile(uid, sanitized.authorName);
    await setDoc(doc(db, 'community_charts', chartId), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function incrementCommunityPlayCount(chart: CommunityChartDoc): Promise<void> {
  if (!auth.currentUser?.uid || !auth.currentUser.emailVerified) return;
  try {
    await updateDoc(doc(db, 'community_charts', chart.chartId), {
      playsCount: (chart.playsCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-blocking telemetry error log
    console.warn('Could not increment play count:', error);
  }
}

export async function toggleCommunityLike(
  chart: CommunityChartDoc,
  currentlyLiked: boolean
): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('請先登入才能按讚收藏');

  const path = `community_charts/${chart.chartId}`;
  const batch = writeBatch(db);
  const likeRef = doc(db, 'community_charts', chart.chartId, 'likes', uid);
  const chartRef = doc(db, 'community_charts', chart.chartId);

  try {
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(chartRef, {
        likesCount: Math.max(0, (chart.likesCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, {
        userId: uid,
        createdAt: serverTimestamp(),
      });
      batch.update(chartRef, {
        likesCount: (chart.likesCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return !currentlyLiked;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserLikedChartIds(uid: string): Promise<Set<string>> {
  const set = new Set<string>();
  try {
    const q = query(
      collection(db, 'community_charts'),
      where('isPublic', '==', true),
      limit(30)
    );
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map(async (d) => {
        const likeSnap = await getDoc(doc(db, 'community_charts', d.id, 'likes', uid));
        if (likeSnap.exists()) set.add(d.id);
      })
    );
  } catch {
    // ignore read errors on optional like check
  }
  return set;
}

export async function deleteCommunityChart(chartId: string): Promise<void> {
  const path = `community_charts/${chartId}`;
  try {
    await deleteDoc(doc(db, 'community_charts', chartId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCommunitySkins(maxCount = 40): Promise<CustomSkinDoc[]> {
  const path = 'community_skins';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(maxCount));
    const snap = await getDocs(q);
    const list: CustomSkinDoc[] = [];
    snap.forEach((docSnap) => {
      list.push(docSnap.data() as CustomSkinDoc);
    });
    list.sort((a, b) => {
      const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
      const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
      return tb - ta;
    });
    return list;
  } catch (error) {
    console.warn('Could not load community skins (falling back to local skins):', error);
    return [];
  }
}

export async function publishCommunitySkin(skin: CustomSkinDoc): Promise<CustomSkinDoc> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('請先登入 Google 帳號才能上傳自製皮膚至商店');

  const skinId = (skin.id || `skin_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `community_skins/${skinId}`;
  const authorName =
    (skin.authorName || auth.currentUser?.displayName || 'Player').trim().slice(0, 60) || 'Player';

  const cleanAssets: CustomSkinDoc['assets'] = {};
  if (skin.assets.tap) cleanAssets.tap = skin.assets.tap.slice(0, 160000);
  if (skin.assets.critical) cleanAssets.critical = skin.assets.critical.slice(0, 160000);
  if (skin.assets.flick) cleanAssets.flick = skin.assets.flick.slice(0, 160000);
  if (skin.assets.slide) cleanAssets.slide = skin.assets.slide.slice(0, 160000);
  if (skin.assets.background) cleanAssets.background = skin.assets.background.slice(0, 160000);

  const payload = {
    id: skinId,
    authorId: uid,
    authorName,
    name: skin.name.trim().slice(0, 60) || '自製皮膚',
    description: (skin.description || '').trim().slice(0, 240),
    price: Math.max(0, Math.min(5000, Math.round(skin.price || 0))),
    themeStyle: 'custom' as const,
    bgMode: skin.bgMode === 'custom' ? ('custom' as const) : ('follow_song' as const),
    assets: cleanAssets,
    sekai: skin.sekai,
    osu: {
      comboColors: skin.osu.comboColors.slice(0, 8),
      ringBorder: skin.osu.ringBorder.slice(0, 64),
      sliderTrack: skin.osu.sliderTrack.slice(0, 64),
    },
    purchasesCount: 0,
    isPublic: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await ensureCreatorProfile(uid, authorName);
    await setDoc(doc(db, 'community_skins', skinId), payload);
    return {
      ...payload,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function incrementSkinPurchaseCount(skin: CustomSkinDoc): Promise<void> {
  if (!auth.currentUser?.uid || !auth.currentUser.emailVerified) return;
  try {
    await updateDoc(doc(db, 'community_skins', skin.id), {
      purchasesCount: (skin.purchasesCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not increment skin purchase count:', error);
  }
}

export async function deleteCommunitySkin(skinId: string): Promise<void> {
  const path = `community_skins/${skinId}`;
  try {
    await deleteDoc(doc(db, 'community_skins', skinId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
