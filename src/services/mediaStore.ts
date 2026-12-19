import { getApp } from 'firebase/app';
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
} from 'firebase/storage';

const DB_NAME = 'memostudio_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';
export const LOCAL_MEDIA_PREFIX = 'local-media://';
export const MAX_INLINE_DATA_URL_CHARS = 440_000;

let storageProbeState: 'unknown' | 'available' | 'unavailable' = 'unknown';

interface StoredBlobRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  updatedAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open media DB'));
  });
}

export async function saveLocalMediaBlob(
  mediaId: string,
  blob: Blob,
  mimeType?: string
): Promise<string> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredBlobRecord = {
        id: mediaId,
        blob,
        mimeType: mimeType || blob.type || 'application/octet-stream',
        updatedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save media blob'));
    });
    return `${LOCAL_MEDIA_PREFIX}${mediaId}`;
  } catch {
    return URL.createObjectURL(blob);
  }
}

export async function getLocalMediaBlob(mediaIdOrUri: string): Promise<Blob | null> {
  const mediaId = mediaIdOrUri.startsWith(LOCAL_MEDIA_PREFIX)
    ? mediaIdOrUri.slice(LOCAL_MEDIA_PREFIX.length)
    : mediaIdOrUri;
  try {
    const db = await openMediaDb();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(mediaId);
      req.onsuccess = () => {
        const rec = req.result as StoredBlobRecord | undefined;
        resolve(rec?.blob ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function resolveMediaPlayableUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (!url.startsWith(LOCAL_MEDIA_PREFIX)) return url;
  const blob = await getLocalMediaBlob(url);
  if (!blob) return undefined;
  return URL.createObjectURL(blob);
}

export async function deleteLocalMediaBlob(mediaIdOrUri: string): Promise<void> {
  const mediaId = mediaIdOrUri.startsWith(LOCAL_MEDIA_PREFIX)
    ? mediaIdOrUri.slice(LOCAL_MEDIA_PREFIX.length)
    : mediaIdOrUri;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(mediaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function clearLocalMediaByPrefix(prefix: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to encode media'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadMediaToCloudStorage(
  uid: string,
  memoId: string,
  itemId: string,
  blob: Blob,
  mimeType?: string
): Promise<{ downloadUrl: string | null; storageUnavailable: boolean }> {
  if (
    storageProbeState === 'unavailable' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return { downloadUrl: null, storageUnavailable: storageProbeState === 'unavailable' };
  }

  try {
    const storage = getStorage(getApp());
    const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '-');
    const safeMemo = memoId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const safeItem = itemId.replace(/[^a-zA-Z0-9_.-]/g, '-');
    const storageRef = ref(storage, `users/${safeUid}/memos/${safeMemo}/${safeItem}`);

    await Promise.race([
      uploadBytes(storageRef, blob, {
        contentType: mimeType || blob.type || 'application/octet-stream',
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('storage-timeout')), 6000)
      ),
    ]);

    const downloadUrl = await getDownloadURL(storageRef);
    storageProbeState = 'available';
    return { downloadUrl, storageUnavailable: false };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'storage/unknown' || code === 'storage/bucket-not-found') {
      storageProbeState = 'unavailable';
      return { downloadUrl: null, storageUnavailable: true };
    }
    return { downloadUrl: null, storageUnavailable: false };
  }
}

export interface StorageDeleteResult {
  url: string;
  ok: boolean;
  status: 'deleted' | 'already-missing' | 'skipped' | 'failed';
  code?: string;
  message?: string;
}

export function isFirebaseStorageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('gs://')) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.hostname === 'firebasestorage.googleapis.com' ||
      parsed.hostname.endsWith('.firebasestorage.app')
    );
  } catch {
    return false;
  }
}

export async function deleteMediaFromCloudStorage(
  url: string,
  timeoutMs = 10_000
): Promise<StorageDeleteResult> {
  if (!isFirebaseStorageUrl(url)) {
    return { url, ok: true, status: 'skipped' };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const storage = getStorage(getApp());
    const deletePromise = deleteObject(ref(storage, url));
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error('Timed out deleting file from cloud storage.');
        (err as { code?: string }).code = 'storage/timeout';
        reject(err);
      }, timeoutMs);
    });

    await Promise.race([deletePromise, timeoutPromise]);
    return { url, ok: true, status: 'deleted' };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'storage/unknown';
    const message = err instanceof Error ? err.message : String(err);

    if (code === 'storage/object-not-found') {
      return { url, ok: true, status: 'already-missing', code };
    }
    return { url, ok: false, status: 'failed', code, message };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
