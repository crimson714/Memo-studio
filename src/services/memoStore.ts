import { User } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { DEFAULT_COLLECTIONS, INITIAL_MEMOS } from '../data/initialMemos';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { FolderColorId, Memo, MemoAttachment, TabLane } from '../types/memo';
import {
  deleteMediaFromCloudStorage,
  isFirebaseStorageUrl,
  LOCAL_MEDIA_PREFIX,
  MAX_INLINE_DATA_URL_CHARS,
  type StorageDeleteResult,
} from './mediaStore';

const VALID_COLORS: ReadonlySet<FolderColorId> = new Set([
  'pink',
  'lavender',
  'teal',
  'peach',
  'orange',
  'cream',
]);

const USER_COLLECTIONS_CACHE_PREFIX = 'memostudio_cloud_collections_v1_';

function getCachedUserCollections(uid: string): string[] | null {
  try {
    const raw = localStorage.getItem(`${USER_COLLECTIONS_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter((c): c is string => typeof c === 'string' && c.trim().length > 0);
    }
  } catch {
    // ignore
  }
  return null;
}

function setCachedUserCollections(uid: string, cols: string[]): void {
  try {
    localStorage.setItem(`${USER_COLLECTIONS_CACHE_PREFIX}${uid}`, JSON.stringify(cols));
  } catch {
    // ignore
  }
}

function isOfflineOrUnavailableError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' && msg.includes('offline') ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline')
  );
}

/**
 * Firestore persistentLocalCache queues writes to IndexedDB immediately, while
 * the returned Promise waits for server ACK. Racing with a short timeout prevents
 * offline or flaky-network saves from hanging UI modals forever.
 */
async function commitWithOfflineQueue(
  writePromise: Promise<unknown>,
  operationType: OperationType,
  path: string
): Promise<{ queuedOffline: boolean }> {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const waitMs = isOffline ? 150 : 2200;

  let settled = false;
  writePromise.catch((err) => {
    if (!settled) return;
    console.warn(`Deferred Firestore sync failure (${operationType} ${path}):`, err);
  });

  try {
    const outcome = await Promise.race([
      writePromise.then(() => 'synced' as const),
      new Promise<'queued'>((resolve) => setTimeout(() => resolve('queued'), waitMs)),
    ]);
    settled = true;
    return { queuedOffline: outcome === 'queued' };
  } catch (error) {
    settled = true;
    if (isOfflineOrUnavailableError(error)) {
      return { queuedOffline: true };
    }
    handleFirestoreError(error, operationType, path);
  }
}

export function sanitizeId(raw: string): string {
  return (
    raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) || `id-${Date.now()}`
  );
}

function normalizeColor(raw: unknown): FolderColorId {
  return typeof raw === 'string' && VALID_COLORS.has(raw as FolderColorId)
    ? (raw as FolderColorId)
    : 'pink';
}

function normalizeTabLane(raw: unknown): TabLane {
  if (raw === 0 || raw === 1 || raw === 2 || raw === 3) return raw;
  return 1;
}

export async function ensureUserWorkspace(user: User): Promise<string[]> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let existingCollections: string[] | null = null;

  // 1. Try local cache first so offline restarts do not fail or stall
  try {
    const cachedSnap = await getDocFromCache(userRef);
    if (cachedSnap.exists()) {
      const data = cachedSnap.data();
      if (Array.isArray(data.collections) && data.collections.length > 0) {
        const cols = data.collections.filter(
          (c): c is string => typeof c === 'string' && c.trim().length > 0
        );
        if (cols.length > 0) {
          setCachedUserCollections(uid, cols);
          return cols;
        }
      }
      return getCachedUserCollections(uid) ?? DEFAULT_COLLECTIONS;
    }
  } catch {
    // Cache miss — continue to server check if online
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return getCachedUserCollections(uid) ?? DEFAULT_COLLECTIONS;
  }

  try {
    const snap = await Promise.race([
      getDoc(userRef),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);

    if (snap === null) {
      return getCachedUserCollections(uid) ?? DEFAULT_COLLECTIONS;
    }

    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data.collections) && data.collections.length > 0) {
        existingCollections = data.collections.filter(
          (c): c is string => typeof c === 'string' && c.trim().length > 0
        );
      }
      const resolved =
        existingCollections && existingCollections.length > 0
          ? existingCollections
          : DEFAULT_COLLECTIONS;
      setCachedUserCollections(uid, resolved);
      return resolved;
    }
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return getCachedUserCollections(uid) ?? DEFAULT_COLLECTIONS;
    }
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  // First-time user: create workspace doc first, then seed starter memos once
  try {
    const displayName =
      (
        user.displayName ||
        user.email?.split('@')[0] ||
        'Memo Studio User'
      )
        .trim()
        .slice(0, 120) || 'Memo Studio User';
    const email = (user.email || 'user@memostudio.app').trim().slice(0, 200);
    const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;

    await commitWithOfflineQueue(
      setDoc(userRef, {
        uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        collections: DEFAULT_COLLECTIONS,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      userPath
    );
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return getCachedUserCollections(uid) ?? DEFAULT_COLLECTIONS;
    }
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  // Seed starter memos in a single batch
  try {
    const batch = writeBatch(db);
    for (const memo of INITIAL_MEMOS) {
      const memoId = sanitizeId(memo.id);
      const memoRef = doc(db, 'users', uid, 'memos', memoId);
      const atts = memo.attachments ?? [];

      batch.set(memoRef, {
        id: memoId,
        ownerId: uid,
        memoNumber: memo.memoNumber.slice(0, 24),
        title: (memo.title || 'Untitled memo').slice(0, 120),
        date: (memo.date || 'Today').slice(0, 32),
        createdAtMs: memo.createdAt,
        collection: (memo.collection || 'Personal').slice(0, 60),
        sourceType: memo.sourceType === 'voice' ? 'voice' : 'written',
        ...(memo.durationSec !== undefined
          ? { durationSec: Math.min(86400, Math.max(0, memo.durationSec)) }
          : {}),
        body: memo.body.slice(0, 20000),
        colorId: normalizeColor(memo.colorId),
        tabLane: normalizeTabLane(memo.tabLane),
        isPinned: Boolean(memo.isPinned),
        isFavorite: Boolean(memo.isFavorite),
        attachmentCount: Math.min(50, atts.length),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const att of atts.slice(0, 50)) {
        if (!att.url || att.url.length > MAX_INLINE_DATA_URL_CHARS) continue;
        const attId = sanitizeId(att.id);
        const attRef = doc(db, 'users', uid, 'memos', memoId, 'attachments', attId);
        batch.set(attRef, {
          id: attId,
          ownerId: uid,
          memoId,
          type: att.type,
          name: (att.name || 'Attachment').slice(0, 160),
          url: att.url,
          ...(att.sizeBytes !== undefined ? { sizeBytes: att.sizeBytes } : {}),
          ...(att.mimeType ? { mimeType: att.mimeType.slice(0, 120) } : {}),
          createdAt: serverTimestamp(),
        });
      }
    }
    await commitWithOfflineQueue(
      batch.commit(),
      OperationType.WRITE,
      `users/${uid}/memos`
    );
  } catch (error) {
    if (!isOfflineOrUnavailableError(error)) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/memos`);
    }
  }

  setCachedUserCollections(uid, DEFAULT_COLLECTIONS);
  return DEFAULT_COLLECTIONS;
}

export function subscribeUserWorkspace(
  uid: string,
  onCollections: (collections: string[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const userRef = doc(db, 'users', uid);
  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (Array.isArray(data.collections) && data.collections.length > 0) {
        const cleaned = data.collections.filter(
          (c): c is string => typeof c === 'string' && c.trim().length > 0
        );
        if (cleaned.length > 0) {
          setCachedUserCollections(uid, cleaned);
          onCollections(cleaned);
        }
      }
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    }
  );
}

export function subscribeUserMemos(
  uid: string,
  onData: (memos: Memo[], meta?: { hasPendingWrites: boolean; fromCache: boolean }) => void,
  onError?: (err: unknown) => void,
  maxItems = 250
): () => void {
  const memosPath = `users/${uid}/memos`;
  const q = query(
    collection(db, 'users', uid, 'memos'),
    where('ownerId', '==', uid),
    orderBy('createdAtMs', 'desc'),
    limit(maxItems)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const next: Memo[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          memoNumber: String(d.memoNumber || 'MEMO 001'),
          title: String(d.title || 'Untitled memo'),
          date: String(d.date || ''),
          createdAt: typeof d.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
          collection: String(d.collection || 'Personal'),
          sourceType: d.sourceType === 'voice' ? 'voice' : 'written',
          durationSec: typeof d.durationSec === 'number' ? d.durationSec : undefined,
          body: String(d.body || ''),
          colorId: normalizeColor(d.colorId),
          tabLane: normalizeTabLane(d.tabLane),
          isPinned: Boolean(d.isPinned),
          isFavorite: Boolean(d.isFavorite),
          attachmentCount:
            typeof d.attachmentCount === 'number' ? d.attachmentCount : 0,
        };
      });
      onData(next, {
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, memosPath);
      }
    }
  );
}

export function subscribeMemoAttachments(
  uid: string,
  memoId: string,
  onData: (atts: MemoAttachment[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeId = sanitizeId(memoId);
  const path = `users/${uid}/memos/${safeId}/attachments`;
  const q = query(
    collection(db, 'users', uid, 'memos', safeId, 'attachments'),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snap) => {
      const atts: MemoAttachment[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const type =
          d.type === 'image' || d.type === 'file' || d.type === 'audio'
            ? d.type
            : 'link';
        return {
          id: String(d.id || docSnap.id),
          type,
          name: String(d.name || 'Attachment'),
          url: String(d.url || ''),
          sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
          mimeType: typeof d.mimeType === 'string' ? d.mimeType : undefined,
        };
      });
      onData(atts);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

function isSyncableAttachmentUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('blob:') || url.startsWith(LOCAL_MEDIA_PREFIX)) return false;
  return url.length <= 450_000;
}

export async function saveMemoToFirestore(
  uid: string,
  memo: Memo,
  previousAttachments: MemoAttachment[] = [],
  knownExists?: boolean
): Promise<{ skippedLargeAttachments: number; queuedOffline: boolean }> {
  const memoId = sanitizeId(memo.id);
  const memoPath = `users/${uid}/memos/${memoId}`;
  const memoRef = doc(db, 'users', uid, 'memos', memoId);

  const allAtts = memo.attachments ?? [];
  const syncableAtts = allAtts
    .filter((att) => isSyncableAttachmentUrl(att.url))
    .slice(0, 50);
  const skippedLargeAttachments = allAtts.length - syncableAtts.length;

  const cleanTitle = (memo.title || 'Untitled memo').trim().slice(0, 120) || 'Untitled memo';
  const cleanNumber = (memo.memoNumber || 'MEMO 001').trim().slice(0, 24) || 'MEMO 001';
  const cleanDate = (memo.date || 'Today').trim().slice(0, 32) || 'Today';
  const cleanCollection = (memo.collection || 'Personal').trim().slice(0, 60) || 'Personal';
  const cleanBody = (memo.body || '').slice(0, 20000);
  const cleanSourceType = memo.sourceType === 'voice' ? 'voice' : 'written';
  const cleanColor = normalizeColor(memo.colorId);
  const cleanLane = normalizeTabLane(memo.tabLane);
  const hasDuration =
    memo.durationSec !== undefined &&
    Number.isFinite(memo.durationSec) &&
    memo.durationSec >= 0;

  let docExists = Boolean(knownExists);
  if (knownExists === undefined) {
    try {
      const cacheSnap = await getDocFromCache(memoRef);
      docExists = cacheSnap.exists();
    } catch {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          const netSnap = await Promise.race([
            getDoc(memoRef),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
          ]);
          if (netSnap) docExists = netSnap.exists();
        } catch {
          docExists = false;
        }
      }
    }
  }

  const batch = writeBatch(db);

  if (!docExists) {
    batch.set(memoRef, {
      id: memoId,
      ownerId: uid,
      memoNumber: cleanNumber,
      title: cleanTitle,
      date: cleanDate,
      createdAtMs: typeof memo.createdAt === 'number' ? memo.createdAt : Date.now(),
      collection: cleanCollection,
      sourceType: cleanSourceType,
      ...(hasDuration
        ? { durationSec: Math.min(86400, Math.max(0, memo.durationSec!)) }
        : {}),
      body: cleanBody,
      colorId: cleanColor,
      tabLane: cleanLane,
      isPinned: Boolean(memo.isPinned),
      isFavorite: Boolean(memo.isFavorite),
      attachmentCount: syncableAtts.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(memoRef, {
      title: cleanTitle,
      collection: cleanCollection,
      sourceType: cleanSourceType,
      durationSec: hasDuration
        ? Math.min(86400, Math.max(0, memo.durationSec!))
        : deleteField(),
      body: cleanBody,
      colorId: cleanColor,
      tabLane: cleanLane,
      isPinned: Boolean(memo.isPinned),
      isFavorite: Boolean(memo.isFavorite),
      attachmentCount: syncableAtts.length,
      updatedAt: serverTimestamp(),
    });
  }

  const prevMap = new Map(
    previousAttachments.map((a) => [sanitizeId(a.id), a])
  );
  const nextIds = new Set(syncableAtts.map((a) => sanitizeId(a.id)));

  for (const prevAtt of previousAttachments) {
    const prevId = sanitizeId(prevAtt.id);
    if (!nextIds.has(prevId)) {
      batch.delete(
        doc(db, 'users', uid, 'memos', memoId, 'attachments', prevId)
      );
      if (prevAtt.url) {
        void deleteMediaFromCloudStorage(prevAtt.url);
      }
    }
  }

  for (const att of syncableAtts) {
    const attId = sanitizeId(att.id);
    const existingAtt = prevMap.get(attId);
    if (!existingAtt || existingAtt.url !== att.url) {
      batch.set(
        doc(db, 'users', uid, 'memos', memoId, 'attachments', attId),
        {
          id: attId,
          ownerId: uid,
          memoId,
          type: att.type,
          name: (att.name || 'Attachment').slice(0, 160),
          url: att.url,
          ...(att.sizeBytes !== undefined ? { sizeBytes: att.sizeBytes } : {}),
          ...(att.mimeType ? { mimeType: att.mimeType.slice(0, 120) } : {}),
          createdAt: serverTimestamp(),
        }
      );
    }
  }

  const { queuedOffline } = await commitWithOfflineQueue(
    batch.commit(),
    docExists ? OperationType.UPDATE : OperationType.CREATE,
    memoPath
  );
  return { skippedLargeAttachments, queuedOffline };
}

export async function toggleMemoFlagInFirestore(
  uid: string,
  memoId: string,
  field: 'isPinned' | 'isFavorite',
  value: boolean
): Promise<{ queuedOffline: boolean }> {
  const safeId = sanitizeId(memoId);
  const path = `users/${uid}/memos/${safeId}`;
  return commitWithOfflineQueue(
    updateDoc(doc(db, 'users', uid, 'memos', safeId), {
      [field]: value,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function deleteMemoFromFirestore(
  uid: string,
  memoId: string
): Promise<{ queuedOffline: boolean }> {
  const safeId = sanitizeId(memoId);
  const path = `users/${uid}/memos/${safeId}`;
  try {
    const attsSnap = await Promise.race([
      getDocs(
        query(
          collection(db, 'users', uid, 'memos', safeId, 'attachments'),
          where('ownerId', '==', uid),
          limit(50)
        )
      ),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);

    const batch = writeBatch(db);
    if (attsSnap) {
      for (const attDoc of attsSnap.docs) {
        const url = String(attDoc.data().url || '');
        if (url) void deleteMediaFromCloudStorage(url);
        batch.delete(attDoc.ref);
      }
    }
    batch.delete(doc(db, 'users', uid, 'memos', safeId));
    return await commitWithOfflineQueue(batch.commit(), OperationType.DELETE, path);
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'memos', safeId));
      return commitWithOfflineQueue(batch.commit(), OperationType.DELETE, path);
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addAttachmentToFirestore(
  uid: string,
  memoId: string,
  att: MemoAttachment
): Promise<{ synced: boolean; queuedOffline: boolean }> {
  if (!isSyncableAttachmentUrl(att.url)) {
    return { synced: false, queuedOffline: false };
  }
  const safeMemoId = sanitizeId(memoId);
  const safeAttId = sanitizeId(att.id);
  const path = `users/${uid}/memos/${safeMemoId}/attachments/${safeAttId}`;

  let existingCount = 0;
  try {
    const existingAtts = await Promise.race([
      getDocs(
        query(
          collection(db, 'users', uid, 'memos', safeMemoId, 'attachments'),
          where('ownerId', '==', uid),
          limit(50)
        )
      ),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    existingCount = existingAtts ? existingAtts.size : 0;
  } catch {
    existingCount = 0;
  }

  const nextCount = Math.min(50, existingCount + 1);
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'users', uid, 'memos', safeMemoId, 'attachments', safeAttId),
    {
      id: safeAttId,
      ownerId: uid,
      memoId: safeMemoId,
      type: att.type,
      name: (att.name || 'Attachment').slice(0, 160),
      url: att.url,
      ...(att.sizeBytes !== undefined ? { sizeBytes: att.sizeBytes } : {}),
      ...(att.mimeType ? { mimeType: att.mimeType.slice(0, 120) } : {}),
      createdAt: serverTimestamp(),
    }
  );
  batch.update(doc(db, 'users', uid, 'memos', safeMemoId), {
    attachmentCount: nextCount,
    updatedAt: serverTimestamp(),
  });

  const { queuedOffline } = await commitWithOfflineQueue(
    batch.commit(),
    OperationType.CREATE,
    path
  );
  return { synced: true, queuedOffline };
}

export async function removeAttachmentFromFirestore(
  uid: string,
  memoId: string,
  attId: string
): Promise<{ queuedOffline: boolean }> {
  const safeMemoId = sanitizeId(memoId);
  const safeAttId = sanitizeId(attId);
  const path = `users/${uid}/memos/${safeMemoId}/attachments/${safeAttId}`;
  let remainingCount = 0;

  try {
    const existingAtts = await Promise.race([
      getDocs(
        query(
          collection(db, 'users', uid, 'memos', safeMemoId, 'attachments'),
          where('ownerId', '==', uid),
          limit(50)
        )
      ),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (existingAtts) {
      const targetDoc = existingAtts.docs.find((d) => d.id === safeAttId);
      if (targetDoc) {
        const url = String(targetDoc.data().url || '');
        if (url) void deleteMediaFromCloudStorage(url);
      }
      remainingCount = existingAtts.docs.filter((d) => d.id !== safeAttId).length;
    }
  } catch {
    remainingCount = 0;
  }

  const batch = writeBatch(db);
  batch.delete(
    doc(db, 'users', uid, 'memos', safeMemoId, 'attachments', safeAttId)
  );
  batch.update(doc(db, 'users', uid, 'memos', safeMemoId), {
    attachmentCount: Math.max(0, remainingCount),
    updatedAt: serverTimestamp(),
  });
  return commitWithOfflineQueue(batch.commit(), OperationType.DELETE, path);
}

export async function saveUserCollections(
  uid: string,
  collections: string[]
): Promise<{ queuedOffline: boolean }> {
  const path = `users/${uid}`;
  const cleaned = collections
    .map((c) => c.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 30);
  const finalCollections = cleaned.length > 0 ? cleaned : DEFAULT_COLLECTIONS;
  setCachedUserCollections(uid, finalCollections);

  return commitWithOfflineQueue(
    updateDoc(doc(db, 'users', uid), {
      collections: finalCollections,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export interface CloudDataCleanupResult {
  deletedMemoCount: number;
  deletedAttachmentCount: number;
  storageDeletedCount: number;
  storageMissingCount: number;
  failedStorageDeletes: StorageDeleteResult[];
  incomplete: boolean;
}

/**
 * Permanently deletes all Cloud Storage objects and Firestore workspace data
 * (attachments, memos, and user doc) belonging to `uid`.
 *
 * All Cloud Storage deletions are awaited BEFORE committing Firestore deletes
 * and BEFORE the caller deletes the Firebase Auth user. If any Storage object
 * fails to delete, its Firestore attachment doc, parent memo doc, and user doc
 * are preserved so the user can retry safely without leaving orphaned files.
 */
export async function deleteAllUserCloudData(
  uid: string
): Promise<CloudDataCleanupResult> {
  const userRef = doc(db, 'users', uid);
  const result: CloudDataCleanupResult = {
    deletedMemoCount: 0,
    deletedAttachmentCount: 0,
    storageDeletedCount: 0,
    storageMissingCount: 0,
    failedStorageDeletes: [],
    incomplete: false,
  };

  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  const storageResultCache = new Map<string, StorageDeleteResult>();

  while (true) {
    const memoQuery: Query<DocumentData> = cursor
      ? query(
          collection(db, 'users', uid, 'memos'),
          where('ownerId', '==', uid),
          startAfter(cursor),
          limit(40)
        )
      : query(
          collection(db, 'users', uid, 'memos'),
          where('ownerId', '==', uid),
          limit(40)
        );

    const memosSnap: QuerySnapshot<DocumentData> = await getDocs(memoQuery);
    if (memosSnap.empty) break;

    const batch = writeBatch(db);
    let ops = 0;
    let lastProcessedDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    let batchHadSkippedMemo = false;

    for (const memoDoc of memosSnap.docs) {
      const attsSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'memos', memoDoc.id, 'attachments'),
          where('ownerId', '==', uid),
          limit(50)
        )
      );

      // Collect and await all unique Cloud Storage URLs for this memo before deleting Firestore docs.
      const uniqueStorageUrls = Array.from(
        new Set(
          attsSnap.docs
            .map((attDoc) => String(attDoc.data().url || ''))
            .filter((url) => isFirebaseStorageUrl(url))
        )
      );

      const uncachedUrls = uniqueStorageUrls.filter(
        (url) => !storageResultCache.has(url)
      );

      if (uncachedUrls.length > 0) {
        const settled = await Promise.all(
          uncachedUrls.map((url) => deleteMediaFromCloudStorage(url))
        );
        for (const item of settled) {
          storageResultCache.set(item.url, item);
          if (item.status === 'deleted') {
            result.storageDeletedCount++;
          } else if (item.status === 'already-missing') {
            result.storageMissingCount++;
          } else if (item.status === 'failed') {
            result.failedStorageDeletes.push(item);
          }
        }
      }

      let memoHasFailedStorage = false;
      let pendingMemoOps = 0;

      for (const attDoc of attsSnap.docs) {
        const url = String(attDoc.data().url || '');
        const storageRes = isFirebaseStorageUrl(url)
          ? storageResultCache.get(url)
          : undefined;

        if (storageRes && !storageRes.ok) {
          // Preserve this attachment doc so a retry can still find and delete the Storage object.
          memoHasFailedStorage = true;
          continue;
        }
        batch.delete(attDoc.ref);
        result.deletedAttachmentCount++;
        pendingMemoOps++;
      }

      if (!memoHasFailedStorage) {
        batch.delete(memoDoc.ref);
        result.deletedMemoCount++;
        pendingMemoOps++;
      } else {
        batchHadSkippedMemo = true;
      }

      ops += pendingMemoOps;
      lastProcessedDoc = memoDoc;
      if (ops >= 400) break;
    }

    if (ops > 0) {
      await batch.commit();
    }

    if (batchHadSkippedMemo) {
      cursor = lastProcessedDoc;
    } else if (memosSnap.docs.length < 40 && lastProcessedDoc === memosSnap.docs[memosSnap.docs.length - 1]) {
      break;
    } else if (lastProcessedDoc !== memosSnap.docs[memosSnap.docs.length - 1]) {
      cursor = lastProcessedDoc;
    }
  }

  result.incomplete = result.failedStorageDeletes.length > 0;
  if (result.incomplete) {
    return result;
  }

  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    const batch = writeBatch(db);
    batch.delete(userRef);
    await batch.commit();
  }

  try {
    localStorage.removeItem(`${USER_COLLECTIONS_CACHE_PREFIX}${uid}`);
  } catch {
    // ignore
  }

  return result;
}
