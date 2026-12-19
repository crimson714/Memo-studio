export type ViewMode = 'grid' | 'stack';

export type FilterKind = 'all' | 'voice' | 'written' | 'pinned' | 'favorites';

export type TabLane = 0 | 1 | 2 | 3;

export type FolderColorId =
  | 'pink'
  | 'lavender'
  | 'teal'
  | 'peach'
  | 'orange'
  | 'cream';

export interface FolderSwatch {
  id: FolderColorId;
  name: string;
  bg: string;
  inkPrimary: string;
  inkMuted: string;
  divider: string;
}

export type AttachmentType = 'link' | 'image' | 'file' | 'audio';

export interface MemoAttachment {
  id: string;
  type: AttachmentType;
  name: string;
  url: string;
  sizeBytes?: number;
  mimeType?: string;
}

export interface Memo {
  id: string;
  memoNumber: string; // e.g. "MEMO 001"
  title: string;
  date: string; // e.g. "09 Dec 2026"
  createdAt: number;
  collection: string;
  sourceType: 'voice' | 'written';
  durationSec?: number;
  body: string;
  transcript?: string;
  colorId: FolderColorId;
  tabLane: TabLane;
  isPinned?: boolean;
  isFavorite?: boolean;
  attachments?: MemoAttachment[];
  attachmentCount?: number;
  audioUrl?: string;
}
