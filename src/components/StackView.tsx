import { Edit3, Heart, Mic, Paperclip, Pin, Trash2, Volume2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FOLDER_SWATCHES } from '../data/initialMemos';
import { Memo, MemoAttachment } from '../types/memo';
import { formatDuration } from '../utils/formatters';
import { AttachmentList } from './AttachmentList';
import { FolderTabShell } from './FolderTabShell';
import { ResolvedAudioPlayer } from './ResolvedMedia';

interface StackViewProps {
  memos: Memo[];
  expandedId: string | null;
  cloudUid?: string;
  onSelectMemo: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onEditMemo: (memo: Memo) => void;
  onDeleteMemo: (id: string) => void;
  onAddAttachment: (memoId: string, att: MemoAttachment) => void;
  onRemoveAttachment: (memoId: string, attId: string) => void;
}

export function StackView({
  memos,
  expandedId,
  cloudUid,
  onSelectMemo,
  onTogglePin,
  onToggleFavorite,
  onEditMemo,
  onDeleteMemo,
  onAddAttachment,
  onRemoveAttachment,
}: StackViewProps) {
  if (memos.length === 0) {
    return null;
  }

  return (
    <div className="w-full max-w-2xl mx-auto pt-1 pb-10">
      <div className="flex flex-col">
        {memos.map((memo, index) => {
          const swatch = FOLDER_SWATCHES[memo.colorId] ?? FOLDER_SWATCHES.pink;
          const isExpanded = expandedId === memo.id;
          const attachments = memo.attachments ?? [];
          const visibleAttachments = attachments.filter((a) => a.type !== 'audio');
          const attCount =
            memo.attachments !== undefined
              ? visibleAttachments.length
              : memo.attachmentCount ?? 0;

          return (
            <div
              key={memo.id}
              style={{ zIndex: index + 1 }}
              className={index === 0 ? 'relative' : 'relative -mt-[26px] sm:-mt-[24px]'}
            >
              <FolderTabShell
                memoNumber={memo.memoNumber}
                tabLane={memo.tabLane}
                swatch={swatch}
                isActive={isExpanded}
                onTabClick={() => onSelectMemo(memo.id)}
              >
                {/* Collapsed / Header Strip */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectMemo(memo.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMemo(memo.id);
                    }
                  }}
                  aria-expanded={isExpanded}
                  className={`w-full px-5 sm:px-6 flex items-center justify-between gap-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#201a1d]/40 transition-all duration-150 ${
                    isExpanded ? 'pt-3.5 pb-4' : 'pt-3 pb-10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      style={{ color: swatch.inkMuted }}
                      className="font-mono text-[12px] tracking-tight"
                    >
                      {memo.date}
                    </span>
                    {memo.isPinned && (
                      <Pin
                        style={{ color: swatch.inkPrimary }}
                        className="w-3.5 h-3.5 fill-current opacity-80"
                        aria-label="Pinned"
                      />
                    )}
                    {memo.isFavorite && (
                      <Heart
                        style={{ color: swatch.inkPrimary }}
                        className="w-3.5 h-3.5 fill-current opacity-80"
                        aria-label="Favorite"
                      />
                    )}
                    {attCount > 0 && !isExpanded && (
                      <span
                        style={{ color: swatch.inkMuted }}
                        className="inline-flex items-center gap-0.5 font-mono text-[11px] opacity-85"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{attCount}</span>
                      </span>
                    )}
                  </div>

                  <span
                    style={{ color: swatch.inkPrimary }}
                    className="text-[14px] sm:text-[15px] font-semibold truncate text-right"
                  >
                    {memo.title}
                  </span>
                </div>

                {/* Expanded Folder Body */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="px-5 sm:px-6 pb-8 space-y-5"
                    >
                      {/* Divider + Quick Actions Bar */}
                      <div
                        style={{ borderColor: swatch.divider }}
                        className="pt-3 border-t flex flex-wrap items-center justify-between gap-2"
                      >
                        <div
                          style={{ color: swatch.inkMuted }}
                          className="flex items-center gap-2 text-[11px] font-mono"
                        >
                          <span>✳ {memo.collection}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            {memo.sourceType === 'voice' && (
                              <Mic className="w-3 h-3" />
                            )}
                            {memo.sourceType === 'voice' ? 'Voice' : 'Written'}
                          </span>
                          {memo.durationSec ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatDuration(memo.durationSec)}</span>
                            </>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(memo.id);
                            }}
                            style={{ color: swatch.inkPrimary }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[34px] whitespace-nowrap shrink-0 ${
                              memo.isPinned ? 'bg-black/10' : 'hover:bg-black/5'
                            }`}
                            aria-pressed={Boolean(memo.isPinned)}
                          >
                            <Pin className={`w-3.5 h-3.5 ${memo.isPinned ? 'fill-current' : ''}`} />
                            <span>{memo.isPinned ? 'Pinned' : 'Pin'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(memo.id);
                            }}
                            style={{ color: swatch.inkPrimary }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[34px] whitespace-nowrap shrink-0 ${
                              memo.isFavorite ? 'bg-black/10' : 'hover:bg-black/5'
                            }`}
                            aria-pressed={Boolean(memo.isFavorite)}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${memo.isFavorite ? 'fill-current' : ''}`}
                            />
                            <span>{memo.isFavorite ? 'Favorited' : 'Favorite'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditMemo(memo);
                            }}
                            style={{ color: swatch.inkPrimary }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-black/5 transition-colors cursor-pointer min-h-[34px] whitespace-nowrap shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteMemo(memo.id);
                            }}
                            style={{ color: swatch.inkMuted }}
                            className="p-2 rounded-lg hover:bg-black/5 transition-colors cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
                            aria-label={`Delete ${memo.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Audio Playback if Recorded */}
                      {memo.audioUrl && (
                        <div
                          style={{ borderColor: swatch.divider }}
                          className="flex items-center gap-3 p-2.5 rounded-xl bg-white/35 border"
                        >
                          <Volume2 className="w-4 h-4 shrink-0 opacity-75" />
                          <ResolvedAudioPlayer src={memo.audioUrl} className="w-full h-8" />
                        </div>
                      )}

                      {/* Note Content */}
                      <div className="space-y-1.5">
                        <div
                          style={{ color: swatch.inkMuted }}
                          className="font-mono text-[10px] font-medium tracking-[1.2px] uppercase"
                        >
                          Note
                        </div>
                        <p
                          style={{ color: swatch.inkPrimary }}
                          className="text-[14.5px] leading-[1.65] whitespace-pre-line max-w-[65ch]"
                        >
                          {memo.body}
                        </p>
                      </div>

                      {/* Attachments (Links, Images, Files) */}
                      <div className="space-y-2">
                        <div
                          style={{ color: swatch.inkMuted }}
                          className="font-mono text-[10px] font-medium tracking-[1.2px] uppercase"
                        >
                          Attachments{' '}
                          {visibleAttachments.length > 0 ? `(${visibleAttachments.length})` : ''}
                        </div>
                        <AttachmentList
                          attachments={visibleAttachments}
                          swatch={swatch}
                          cloudContext={
                            cloudUid ? { uid: cloudUid, memoId: memo.id } : undefined
                          }
                          onAddAttachment={(att) => onAddAttachment(memo.id, att)}
                          onRemoveAttachment={(attId) =>
                            onRemoveAttachment(memo.id, attId)
                          }
                          compact
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </FolderTabShell>
            </div>
          );
        })}
      </div>
    </div>
  );
}
