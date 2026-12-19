import { Memo, MemoAttachment } from '../types/memo';
import {
  MAX_INLINE_DATA_URL_CHARS,
  saveLocalMediaBlob,
  uploadMediaToCloudStorage,
} from '../services/mediaStore';

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || seconds === null) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTodayDisplay(): string {
  const now = new Date();
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const dd = String(now.getDate()).padStart(2, '0');
  const mon = months[now.getMonth()];
  const yyyy = now.getFullYear();
  return `${dd} ${mon} ${yyyy}`;
}

export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function sortMemos(memos: Memo[], newestFirst: boolean): Memo[] {
  return [...memos].sort((a, b) => {
    const aPinned = Boolean(a.isPinned);
    const bPinned = Boolean(b.isPinned);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    return newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt;
  });
}

async function compressImageFile(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

  if (rawDataUrl.length <= 320_000) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1100;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      let compressed = canvas.toDataURL('image/jpeg', 0.78);
      if (compressed.length > 420_000) {
        compressed = canvas.toDataURL('image/jpeg', 0.58);
      }
      resolve(compressed);
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export async function readFileAsAttachment(
  file: File,
  type: 'image' | 'file',
  cloudContext?: { uid: string; memoId: string }
): Promise<MemoAttachment> {
  const MAX_SYNC_DATA_URL_BYTES = 310_000;
  const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let url = '';

  if (type === 'image') {
    const dataUrl = await compressImageFile(file);
    if (dataUrl.length <= MAX_INLINE_DATA_URL_CHARS) {
      url = dataUrl;
    }
  } else if (file.size <= MAX_SYNC_DATA_URL_BYTES) {
    url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  if (!url && cloudContext) {
    const { downloadUrl } = await uploadMediaToCloudStorage(
      cloudContext.uid,
      cloudContext.memoId,
      attId,
      file,
      file.type
    );
    if (downloadUrl) {
      url = downloadUrl;
    }
  }

  if (!url) {
    // Persist binary blob in IndexedDB so it survives APK/browser restarts
    const mediaKey = cloudContext
      ? `u-${cloudContext.uid}-${attId}`
      : `local-${attId}`;
    url = await saveLocalMediaBlob(mediaKey, file, file.type);
  }

  return {
    id: attId,
    type,
    name: file.name.slice(0, 160),
    url,
    sizeBytes: file.size,
    mimeType: file.type ? file.type.slice(0, 120) : undefined,
  };
}
