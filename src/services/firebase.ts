import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  sendEmailVerification,
  applyActionCode,
  updatePassword,
  reload,
  User as FirebaseUser,
} from 'firebase/auth';
import { getFirestore, doc, getDoc, getDocFromServer, setDoc } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, uploadString, getDownloadURL } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Initialize Firestore with custom database ID (CRITICAL)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Initialize Auth
export const auth = getAuth(app);
auth.languageCode = 'pt-BR';
export const googleProvider = new GoogleAuthProvider();

// Initialize Firebase Storage (with short retry ceiling so unprovisioned buckets fall back fast)
export const firebaseStorage = getStorage(app);
firebaseStorage.maxOperationRetryTime = 4000;
firebaseStorage.maxUploadRetryTime = 4000;

// Error handler types conforming to Firebase skill specifications
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Connection check on boot
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client is offline or connecting. Check network configuration.');
    }
    return false;
  }
}

// Execute connection test
testConnection();

let firebaseStorageUnavailable = false;

const MAX_FALLBACK_BASE64_LENGTH = 600_000; // ~450 KB raw image, safely below Firestore 1MB doc limit
const mediaDataUrlCache = new Map<string, string>();
const mediaInflightResolvers = new Map<string, Promise<string | null>>();

export function extractMediaId(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const match = trimmed.match(/^(?:https?:\/\/[^/]+)?\/api\/media\/([a-zA-Z0-9_.-]+)(?:\?.*)?$/);
  return match ? match[1] : null;
}

export function getCachedMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const mediaId = extractMediaId(url);
  if (!mediaId) return url;
  return mediaDataUrlCache.get(mediaId);
}

export async function resolveMediaUrl(url?: string | null): Promise<string | null> {
  if (!url) return null;
  const mediaId = extractMediaId(url);
  if (!mediaId) return url;

  const cached = mediaDataUrlCache.get(mediaId);
  if (cached) return cached;

  const inflight = mediaInflightResolvers.get(mediaId);
  if (inflight) return inflight;

  const promise = (async (): Promise<string | null> => {
    try {
      const snap = await getDoc(doc(db, 'media', mediaId));
      if (snap.exists()) {
        const docData = snap.data() as { contentType?: unknown; data?: unknown };
        const contentType = typeof docData.contentType === 'string' ? docData.contentType : '';
        const base64Data = typeof docData.data === 'string' ? docData.data : '';
        if (
          ['image/jpeg', 'image/png', 'image/webp'].includes(contentType) &&
          base64Data.length > 0
        ) {
          const dataUrl = `data:${contentType};base64,${base64Data}`;
          mediaDataUrlCache.set(mediaId, dataUrl);
          return dataUrl;
        }
      }

      if (typeof fetch === 'function') {
        const resp = await fetch(`/api/media/${encodeURIComponent(mediaId)}`);
        const ct = resp.headers.get('content-type') || '';
        if (resp.ok && ct.startsWith('image/')) {
          const blob = await resp.blob();
          const dataUrl = await blobToDataUrl(blob);
          mediaDataUrlCache.set(mediaId, dataUrl);
          return dataUrl;
        }
      }
    } catch {
      // Ignore Firestore/network errors so components can gracefully show fallback initials
    } finally {
      mediaInflightResolvers.delete(mediaId);
    }
    return null;
  })();

  mediaInflightResolvers.set(mediaId, promise);
  return promise;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.readAsDataURL(blob);
  });
}

async function ensureCompactImageDataUrl(dataUrl: string): Promise<string> {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl;
  if (dataUrl.slice(commaIdx + 1).length <= MAX_FALLBACK_BASE64_LENGTH) {
    return dataUrl;
  }

  // Recompress large images so they stay compact for Firestore media storage
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        let maxDim = 960;
        let quality = 0.8;
        let result = dataUrl;

        for (let attempt = 0; attempt < 4; attempt++) {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) break;
          ctx.drawImage(img, 0, 0, width, height);
          result = canvas.toDataURL('image/jpeg', quality);
          const payloadLen = result.length - (result.indexOf(',') + 1);
          if (payloadLen <= MAX_FALLBACK_BASE64_LENGTH) {
            resolve(result);
            return;
          }
          maxDim = Math.round(maxDim * 0.75);
          quality = Math.max(0.55, quality - 0.1);
        }
        resolve(result);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Não foi possível processar a imagem selecionada.'));
    img.src = dataUrl;
  });
}

function isStorageUnavailableError(err: unknown): boolean {
  const code = typeof (err as { code?: unknown })?.code === 'string'
    ? (err as { code: string }).code
    : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'storage/unknown' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/unauthenticated' ||
    code === 'storage/unauthorized' ||
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/app-deleted' ||
    code === 'storage/invalid-url' ||
    msg.includes('storage/unknown') ||
    msg.includes('retry-limit-exceeded') ||
    msg.includes('not found') ||
    msg.includes('404') ||
    msg.includes('403') ||
    msg.includes('cors') ||
    msg.includes('network')
  );
}

/**
 * Uploads an image/media File, Blob, or data: URL to Firebase Storage (when provisioned)
 * with automatic fallback to Firestore /media/{mediaId} served via /api/media/:mediaId.
 */
export async function uploadMediaToStorage(storagePath: string, input: File | Blob | string): Promise<string> {
  if (typeof input === 'string') {
    if (input.startsWith('https://') || input.startsWith('/api/media/')) {
      return input;
    }
    if (!input.startsWith('data:')) {
      throw new Error('Formato de mídia inválido para upload.');
    }
  }

  const safePath = storagePath.replace(/[^a-zA-Z0-9/_.-]/g, '_');

  if (!firebaseStorageUnavailable) {
    try {
      const storageRef = ref(firebaseStorage, safePath);
      if (typeof input === 'string') {
        await uploadString(storageRef, input, 'data_url');
      } else {
        await uploadBytes(storageRef, input);
      }
      return await getDownloadURL(storageRef);
    } catch (err) {
      if (!isStorageUnavailableError(err)) {
        throw err;
      }
      firebaseStorageUnavailable = true;
    }
  }

  // Fallback: store compact image asset in /media/{mediaId} and serve at /api/media/{mediaId}
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Faça login novamente para enviar imagens.');
  }

  const rawDataUrl = typeof input === 'string' ? input : await blobToDataUrl(input);
  const compactDataUrl = await ensureCompactImageDataUrl(rawDataUrl);
  const match = compactDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
  if (!match) {
    throw new Error('Formato de imagem não suportado. Utilize JPG, PNG ou WebP.');
  }

  const contentType = match[1].toLowerCase() as 'image/jpeg' | 'image/png' | 'image/webp';
  const base64Data = match[2];
  if (base64Data.length > 650_000) {
    throw new Error('A imagem selecionada é muito grande. Tente uma foto menor.');
  }

  const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
  const mediaId = `med_${currentUser.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  await setDoc(doc(db, 'media', mediaId), {
    id: mediaId,
    ownerId: currentUser.uid,
    contentType,
    data: base64Data,
    sizeBytes: estimatedBytes,
    createdAt: new Date().toISOString(),
  });

  mediaDataUrlCache.set(mediaId, `data:${contentType};base64,${base64Data}`);
  return `/api/media/${mediaId}`;
}

/**
 * Recursively strips `undefined` properties and array entries from plain objects
 * so Firestore setDoc/updateDoc/addDoc calls never fail with "Unsupported field value: undefined".
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== undefined)
      .map(item => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const result: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        result[k] = stripUndefinedDeep(v);
      }
    });
    return result as T;
  }
  return value;
}

export {
  fbSignOut,
  onAuthStateChanged,
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  sendEmailVerification,
  applyActionCode,
  updatePassword,
  reload,
};
export type { FirebaseUser };
