import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { blobToDataUrl, LOCAL_MEDIA_PREFIX } from '../services/mediaStore';
import { FolderSwatch, MemoAttachment } from '../types/memo';
import { extractDomain, formatFileSize, readFileAsAttachment } from '../utils/formatters';
import { useBackButtonHandler } from '../utils/modalBackStack';
import { useResolvedMediaUrl } from './ResolvedMedia';

async function triggerNativeOrWebDownload(
  href: string | undefined,
  fileName: string,
  mimeType?: string
): Promise<boolean> {
  if (!href) return false;
  const nativeBridge = (window as unknown as {
    MemoDownloadBridge?: { saveDataUrl: (name: string, mime: string, dataUrl: string) => void };
  }).MemoDownloadBridge;

  if (!nativeBridge) {
    return false;
  }

  try {
    if (href.startsWith('data:')) {
      nativeBridge.saveDataUrl(fileName, mimeType || '', href);
      return true;
    }
    if (href.startsWith('blob:')) {
      const resp = await fetch(href);
      const blob = await resp.blob();
      const dataUrl = await blobToDataUrl(blob);
      nativeBridge.saveDataUrl(fileName, mimeType || blob.type || '', dataUrl);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

interface AttachmentListProps {
  attachments: MemoAttachment[];
  swatch?: FolderSwatch;
  cloudContext?: { uid: string; memoId: string };
  onAddAttachment?: (att: MemoAttachment) => void;
  onRemoveAttachment?: (attId: string) => void;
  compact?: boolean;
}

function AttachmentImageCard({
  img,
  swatch,
  cardRowStyle,
  failed,
  onMarkFailed,
  onPreview,
  onRemove,
}: {
  img: MemoAttachment;
  swatch?: FolderSwatch;
  cardRowStyle?: React.CSSProperties;
  failed: boolean;
  onMarkFailed: () => void;
  onPreview: () => void;
  onRemove?: () => void;
}) {
  const { resolvedUrl, resolving } = useResolvedMediaUrl(img.url);
  const hasSwatch = Boolean(swatch);

  return (
    <div
      style={cardRowStyle}
      className={
        hasSwatch
          ? 'group relative rounded-xl border overflow-hidden'
          : 'group relative rounded-xl border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] overflow-hidden'
      }
    >
      {!failed && (resolvedUrl || resolving) ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview();
          }}
          className="block w-full h-24 overflow-hidden cursor-pointer focus:outline-none"
        >
          {resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={img.name}
              referrerPolicy="no-referrer"
              onError={onMarkFailed}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
            />
          ) : (
            <div className="w-full h-full bg-black/5 animate-pulse" />
          )}
        </button>
      ) : (
        <div className="w-full h-24 flex flex-col items-center justify-center px-2 text-center">
          <ImageIcon className="w-5 h-5 mb-1 opacity-60" />
          <span className="text-[11px] truncate max-w-full">{img.name}</span>
        </div>
      )}
      <div className="px-2 py-1.5 flex items-center justify-between gap-1.5">
        <span
          style={hasSwatch ? { color: swatch?.inkPrimary } : undefined}
          className="text-[11px] font-medium truncate text-[#382b31] dark:text-[#f4eaf0]"
        >
          {img.name}
        </span>
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label={`Remove ${img.name}`}
            style={hasSwatch ? { color: swatch?.inkMuted } : undefined}
            className="p-1 rounded text-[#8c7c83] hover:opacity-70 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}

function AttachmentFileRow({
  file,
  swatch,
  cardRowStyle,
  cardRowClass,
  canPreview,
  onPreview,
  onRemove,
}: {
  file: MemoAttachment;
  swatch?: FolderSwatch;
  cardRowStyle?: React.CSSProperties;
  cardRowClass: string;
  canPreview: boolean;
  onPreview: () => void;
  onRemove?: () => void;
}) {
  const { resolvedUrl } = useResolvedMediaUrl(file.url);
  const hasSwatch = Boolean(swatch);
  const href = resolvedUrl ?? (file.url.startsWith(LOCAL_MEDIA_PREFIX) ? undefined : file.url);

  return (
    <div style={cardRowStyle} className={cardRowClass}>
      {canPreview ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview();
          }}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left hover:underline cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span
            style={hasSwatch ? { color: swatch?.inkPrimary } : undefined}
            className="text-xs font-medium truncate text-[#382b31] dark:text-[#f4eaf0]"
          >
            {file.name}
          </span>
          {file.sizeBytes ? (
            <span
              style={hasSwatch ? { color: swatch?.inkMuted } : undefined}
              className="font-mono text-[11px] shrink-0 text-[#8c7c83]"
            >
              · {formatFileSize(file.sizeBytes)}
            </span>
          ) : null}
        </button>
      ) : (
        <a
          href={href}
          download={file.name}
          onClick={(e) => {
            e.stopPropagation();
            if (!href) {
              e.preventDefault();
              return;
            }
            if (href.startsWith('data:') || href.startsWith('blob:')) {
              const nativeBridge = (window as unknown as {
                MemoDownloadBridge?: unknown;
              }).MemoDownloadBridge;
              if (nativeBridge) {
                e.preventDefault();
                void triggerNativeOrWebDownload(href, file.name, file.mimeType);
              }
            }
          }}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left hover:underline"
        >
          <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span
            style={hasSwatch ? { color: swatch?.inkPrimary } : undefined}
            className="text-xs font-medium truncate text-[#382b31] dark:text-[#f4eaf0]"
          >
            {file.name}
          </span>
          {file.sizeBytes ? (
            <span
              style={hasSwatch ? { color: swatch?.inkMuted } : undefined}
              className="font-mono text-[11px] shrink-0 text-[#8c7c83]"
            >
              · {formatFileSize(file.sizeBytes)}
            </span>
          ) : null}
        </a>
      )}

      <div className="flex items-center gap-1 shrink-0">
        {canPreview && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPreview();
            }}
            title="Preview file"
            aria-label={`Preview ${file.name}`}
            style={hasSwatch ? { color: swatch?.inkPrimary } : undefined}
            className="p-1.5 rounded text-[#382b31] dark:text-[#f4eaf0] hover:opacity-70 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        )}

        {href && (
          <a
            href={href}
            download={file.name}
            onClick={(e) => {
              e.stopPropagation();
              if (href.startsWith('data:') || href.startsWith('blob:')) {
                const nativeBridge = (window as unknown as {
                  MemoDownloadBridge?: unknown;
                }).MemoDownloadBridge;
                if (nativeBridge) {
                  e.preventDefault();
                  void triggerNativeOrWebDownload(href, file.name, file.mimeType);
                }
              }
            }}
            title="Download file"
            aria-label={`Download ${file.name}`}
            style={hasSwatch ? { color: swatch?.inkPrimary } : undefined}
            className="p-1.5 rounded text-[#382b31] dark:text-[#f4eaf0] hover:opacity-70"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        )}

        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label={`Remove ${file.name}`}
            style={hasSwatch ? { color: swatch?.inkMuted } : undefined}
            className="p-1.5 rounded text-[#8c7c83] hover:opacity-70 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function AttachmentPreviewModal({
  previewItem,
  onClose,
}: {
  previewItem: MemoAttachment;
  onClose: () => void;
}) {
  const { resolvedUrl, resolving } = useResolvedMediaUrl(previewItem.url);
  const [textContent, setTextContent] = useState<string | null>(null);

  useBackButtonHandler(true, () => {
    onClose();
    return true;
  });

  const isText =
    Boolean(previewItem.mimeType?.startsWith('text/')) ||
    previewItem.url.startsWith('data:text/');
  const isPdf =
    previewItem.mimeType === 'application/pdf' ||
    previewItem.url.startsWith('data:application/pdf');

  useEffect(() => {
    if (!isText || !resolvedUrl) {
      setTextContent(null);
      return;
    }

    if (resolvedUrl.startsWith('data:text/')) {
      try {
        const commaIdx = resolvedUrl.indexOf(',');
        if (commaIdx !== -1) {
          const header = resolvedUrl.slice(0, commaIdx);
          const payload = resolvedUrl.slice(commaIdx + 1);
          setTextContent(
            header.includes(';base64') ? atob(payload) : decodeURIComponent(payload)
          );
          return;
        }
      } catch {
        setTextContent(null);
      }
    }

    let cancelled = false;
    fetch(resolvedUrl)
      .then((res) => res.text())
      .then((txt) => {
        if (!cancelled) setTextContent(txt);
      })
      .catch(() => {
        if (!cancelled) setTextContent(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isText, resolvedUrl]);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] bg-[#251b21]/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative max-w-3xl w-full bg-[#fffaf9] dark:bg-[#282229] text-[#201a1d] dark:text-[#f6eaf0] rounded-[15px] p-4 shadow-2xl border border-[#eadde1] dark:border-[#42353e]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 pb-3 mb-3 border-b border-[#eadde1] dark:border-[#42353e]">
          <div className="min-w-0">
            <div className="font-mono text-[9px] tracking-[1.4px] uppercase text-[#a28f97]">
              ATTACHMENT PREVIEW
            </div>
            <div className="text-sm font-semibold truncate">{previewItem.name}</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {resolvedUrl && (
              <a
                href={resolvedUrl}
                download={previewItem.name}
                onClick={(e) => {
                  if (resolvedUrl.startsWith('data:') || resolvedUrl.startsWith('blob:')) {
                    const nativeBridge = (window as unknown as {
                      MemoDownloadBridge?: unknown;
                    }).MemoDownloadBridge;
                    if (nativeBridge) {
                      e.preventDefault();
                      void triggerNativeOrWebDownload(
                        resolvedUrl,
                        previewItem.name,
                        previewItem.mimeType
                      );
                    }
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f4eaed] dark:bg-[#392e38] text-xs font-medium hover:opacity-85"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#f4e8eb] dark:bg-[#362c36] flex items-center justify-center hover:opacity-80 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {resolving ? (
          <div className="py-12 text-center text-xs text-[#8c7c83]">
            Loading attachment…
          </div>
        ) : !resolvedUrl ? (
          <div className="py-12 text-center text-xs text-[#8c7c83]">
            This large file is stored locally on the original device only.
          </div>
        ) : previewItem.type === 'image' ? (
          <img
            src={resolvedUrl}
            alt={previewItem.name}
            referrerPolicy="no-referrer"
            className="w-full max-h-[72vh] object-contain rounded-xl bg-black/5"
          />
        ) : isPdf ? (
          <iframe
            src={resolvedUrl}
            title={previewItem.name}
            className="w-full h-[70vh] rounded-xl border border-[#eadde1] dark:border-[#42353e] bg-white"
          />
        ) : (
          <pre className="w-full max-h-[65vh] overflow-auto p-4 rounded-xl bg-[#fbf3f4] dark:bg-[#211d21] border border-[#eadde1] dark:border-[#42353e] font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {textContent ??
              'Preview not available for this file format. Use Download above.'}
          </pre>
        )}
      </div>
    </div>,
    document.body
  );
}

export function AttachmentList({
  attachments,
  swatch,
  cloudContext,
  onAddAttachment,
  onRemoveAttachment,
  compact = false,
}: AttachmentListProps) {
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [previewItem, setPreviewItem] = useState<MemoAttachment | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPreviewItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [previewItem]);

  const hasSwatch = Boolean(swatch);
  const inkPrimary = swatch?.inkPrimary;
  const inkMuted = swatch?.inkMuted;
  const divider = swatch?.divider;

  const handleLinkSubmit = () => {
    const rawUrl = linkUrl.trim();
    if (!rawUrl || !onAddAttachment) return;

    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    onAddAttachment({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'link',
      name: linkLabel.trim() || extractDomain(normalizedUrl),
      url: normalizedUrl,
    });
    setLinkUrl('');
    setLinkLabel('');
    setShowLinkForm(false);
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'image' | 'file'
  ) => {
    const files = e.target.files;
    if (!files || !files.length || !onAddAttachment) return;
    for (const file of Array.from(files)) {
      const att = await readFileAsAttachment(file, type, cloudContext);
      onAddAttachment(att);
    }
    e.target.value = '';
  };

  const isPreviewableFile = (file: MemoAttachment): boolean => {
    return (
      Boolean(file.mimeType?.startsWith('text/')) ||
      file.url.startsWith('data:text/') ||
      file.mimeType === 'application/pdf' ||
      file.url.startsWith('data:application/pdf')
    );
  };

  const links = attachments.filter((a) => a.type === 'link');
  const images = attachments.filter((a) => a.type === 'image');
  const files = attachments.filter((a) => a.type === 'file');

  const btnStyle = hasSwatch
    ? {
        color: inkPrimary,
        borderColor: divider,
        backgroundColor: 'rgba(255, 255, 255, 0.28)',
      }
    : undefined;

  const btnClass = hasSwatch
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[#382b31] dark:text-[#f4eaf0] text-xs font-medium hover:bg-[#f7e9ed] dark:hover:bg-[#3d313c] transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]';

  const cardRowStyle = hasSwatch
    ? { borderColor: divider, backgroundColor: 'rgba(255, 255, 255, 0.28)' }
    : undefined;

  const cardRowClass = hasSwatch
    ? 'flex items-center justify-between gap-3 px-3 py-2 rounded-xl border'
    : 'flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830]';

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {onAddAttachment && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLinkForm((v) => !v)}
            style={btnStyle}
            className={btnClass}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Add Link</span>
          </button>

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            style={btnStyle}
            className={btnClass}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Add Image</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={btnStyle}
            className={btnClass}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Add File</span>
          </button>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleFileChange(e, 'image')}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFileChange(e, 'file')}
          />
        </div>
      )}

      {showLinkForm && onAddAttachment && (
        <div
          style={cardRowStyle}
          className={
            hasSwatch
              ? 'p-3 rounded-xl border space-y-2'
              : 'p-3 rounded-xl border border-[#eadde1] dark:border-[#51424d] bg-[#fbf3f4] dark:bg-[#302830] space-y-2'
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleLinkSubmit();
                }
              }}
              placeholder="https://example.com/article"
              className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#241e24] text-[#201a1d] dark:text-[#f4eaf0] border border-[#eadde1] dark:border-[#51424d] focus:outline-none focus:border-[#d18aa3]"
            />
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleLinkSubmit();
                }
              }}
              placeholder="Title (optional)"
              className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#241e24] text-[#201a1d] dark:text-[#f4eaf0] border border-[#eadde1] dark:border-[#51424d] focus:outline-none focus:border-[#d18aa3]"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLinkForm(false)}
              style={hasSwatch ? { color: inkMuted } : undefined}
              className="px-3 py-1.5 text-xs font-medium text-[#8c7c83] hover:opacity-80 cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLinkSubmit}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Attach</span>
            </button>
          </div>
        </div>
      )}

      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {images.map((img) => (
            <AttachmentImageCard
              key={img.id}
              img={img}
              swatch={swatch}
              cardRowStyle={cardRowStyle}
              failed={Boolean(failedImages[img.id])}
              onMarkFailed={() =>
                setFailedImages((prev) => ({ ...prev, [img.id]: true }))
              }
              onPreview={() => setPreviewItem(img)}
              onRemove={
                onRemoveAttachment ? () => onRemoveAttachment(img.id) : undefined
              }
            />
          ))}
        </div>
      )}

      {links.length > 0 && (
        <div className="space-y-1.5">
          {links.map((link) => (
            <div key={link.id} style={cardRowStyle} className={cardRowClass}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                style={hasSwatch ? { color: inkPrimary } : undefined}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-[#382b31] dark:text-[#f4eaf0] hover:underline"
              >
                <Link2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span className="text-xs font-medium truncate">{link.name}</span>
                <span
                  style={hasSwatch ? { color: inkMuted } : undefined}
                  className="text-[11px] hidden sm:inline truncate text-[#8c7c83]"
                >
                  · {extractDomain(link.url)}
                </span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
              </a>
              {onRemoveAttachment && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveAttachment(link.id);
                  }}
                  aria-label={`Remove ${link.name}`}
                  style={hasSwatch ? { color: inkMuted } : undefined}
                  className="p-1.5 rounded text-[#8c7c83] hover:opacity-70 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <div className="space-y-1.5">
          {files.map((file) => (
            <AttachmentFileRow
              key={file.id}
              file={file}
              swatch={swatch}
              cardRowStyle={cardRowStyle}
              cardRowClass={cardRowClass}
              canPreview={isPreviewableFile(file)}
              onPreview={() => setPreviewItem(file)}
              onRemove={
                onRemoveAttachment ? () => onRemoveAttachment(file.id) : undefined
              }
            />
          ))}
        </div>
      )}

      {previewItem && (
        <AttachmentPreviewModal
          previewItem={previewItem}
          onClose={() => setPreviewItem(null)}
        />
      )}
    </div>
  );
}
