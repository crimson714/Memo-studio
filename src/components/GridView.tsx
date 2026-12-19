import { Heart, Mic, Paperclip, Pin } from 'lucide-react';
import { FOLDER_SWATCHES } from '../data/initialMemos';
import { Memo } from '../types/memo';

interface GridViewProps {
  memos: Memo[];
  onOpenMemo: (memo: Memo) => void;
  onTogglePin: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

export function GridView({
  memos,
  onOpenMemo,
  onTogglePin,
  onToggleFavorite,
}: GridViewProps) {
  if (memos.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 min-[391px]:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 pb-10">
      {memos.map((memo) => {
        const swatch = FOLDER_SWATCHES[memo.colorId] ?? FOLDER_SWATCHES.pink;
        const attCount =
          memo.attachments !== undefined
            ? memo.attachments.filter((a) => a.type !== 'audio').length
            : memo.attachmentCount ?? 0;

        return (
          <div
            key={memo.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpenMemo(memo)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenMemo(memo);
              }
            }}
            style={{
              backgroundColor: swatch.bg,
              color: swatch.inkPrimary,
            }}
            className="relative rounded-[10px] border border-black/[0.04] p-4 sm:p-[18px] pb-12 min-h-[195px] sm:min-h-[208px] overflow-hidden cursor-pointer shadow-[0_7px_22px_rgba(72,41,53,0.045)] hover:-translate-y-1 hover:shadow-[0_18px_50px_rgba(77,40,48,0.08)] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#201a1d]/40"
          >
            {/* Signature Top-Left Subtle Tab Notch */}
            <span
              aria-hidden="true"
              className="absolute top-0 left-0 w-[62px] h-[6px] bg-black/[0.09] rounded-br-[5px]"
            />

            {/* Top Meta Row: MEMO 001 + Date */}
            <div
              style={{ color: swatch.inkMuted }}
              className="flex items-center justify-between gap-2 font-mono text-[10px] opacity-85"
            >
              <span className="font-medium tracking-[0.7px] whitespace-nowrap">
                {memo.memoNumber}
              </span>
              <span className="text-[9px] whitespace-nowrap">{memo.date}</span>
            </div>

            {/* Pin & Favorite Action Icons (top right, below date) */}
            <div className="flex items-center justify-end gap-0.5 mt-1.5 -mr-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin(memo.id);
                }}
                aria-label={memo.isPinned ? 'Unpin memo' : 'Pin memo'}
                aria-pressed={Boolean(memo.isPinned)}
                style={{ color: swatch.inkMuted }}
                className={`p-1.5 rounded-md transition-opacity cursor-pointer ${
                  memo.isPinned
                    ? 'opacity-100 bg-black/[0.08]'
                    : 'opacity-45 hover:opacity-100 hover:bg-black/[0.05]'
                }`}
              >
                <Pin className={`w-3.5 h-3.5 ${memo.isPinned ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(memo.id);
                }}
                aria-label={
                  memo.isFavorite ? 'Remove from favorites' : 'Add to favorites'
                }
                aria-pressed={Boolean(memo.isFavorite)}
                style={{ color: swatch.inkMuted }}
                className={`p-1.5 rounded-md transition-opacity cursor-pointer ${
                  memo.isFavorite
                    ? 'opacity-100'
                    : 'opacity-45 hover:opacity-100 hover:bg-black/[0.05]'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${memo.isFavorite ? 'fill-current' : ''}`}
                />
              </button>
            </div>

            {/* Card Title */}
            <h3
              style={{ color: swatch.inkPrimary }}
              className="mt-1 mb-2 text-[17px] sm:text-[18px] font-bold leading-[1.15] tracking-[-0.5px] max-w-[95%]"
            >
              {memo.title}
            </h3>

            {/* Body Preview */}
            <p
              style={{ color: swatch.inkMuted }}
              className="text-[11.5px] sm:text-[12px] leading-[1.5] opacity-90 line-clamp-3"
            >
              {memo.body}
            </p>

            {/* Bottom Footer: Collection + Voice/Attachment indicator (NO MOOD!) */}
            <div
              style={{ color: swatch.inkMuted }}
              className="absolute bottom-[13px] left-4 right-4 sm:left-[18px] sm:right-[16px] flex items-center justify-between gap-2 font-mono text-[9.5px] opacity-85"
            >
              <span className="truncate">✳ {memo.collection}</span>

              <div className="flex items-center gap-2 shrink-0">
                {memo.sourceType === 'voice' && (
                  <span className="inline-flex items-center gap-0.5" title="Voice note">
                    <Mic className="w-3 h-3" />
                  </span>
                )}
                {attCount > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5"
                    title={`${attCount} attachment(s)`}
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>{attCount}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
