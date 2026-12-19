import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Edit3,
  Heart,
  Mic,
  PenLine,
  Pin,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { FOLDER_SWATCHES, SWATCH_LIST } from '../data/initialMemos';
import {
  blobToDataUrl,
  MAX_INLINE_DATA_URL_CHARS,
  saveLocalMediaBlob,
  uploadMediaToCloudStorage,
} from '../services/mediaStore';
import { FolderColorId, Memo, MemoAttachment, TabLane } from '../types/memo';
import { formatDuration, formatTodayDisplay } from '../utils/formatters';
import { useBackButtonHandler } from '../utils/modalBackStack';
import { AttachmentList } from './AttachmentList';
import { ResolvedAudioPlayer } from './ResolvedMedia';

interface MemoSpeechPlugin {
  getSpeechAvailability(): Promise<{ available: boolean; permission: string }>;
  openAppSettings(): Promise<void>;
  startListening(options?: { lang?: string }): Promise<{ started: boolean }>;
  stopListening(): Promise<{ finalText?: string }>;
  dictateOnce(options?: { lang?: string }): Promise<{ text?: string; cancelled?: boolean }>;
  addListener(
    eventName: 'speechTranscript',
    listenerFunc: (data: { text: string; isFinal: boolean }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'speechError',
    listenerFunc: (data: { code: number; message: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const MemoSpeech = registerPlugin<MemoSpeechPlugin>('MemoSpeech');

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

interface MemoModalProps {
  isOpen: boolean;
  memo: Memo | null;
  initialMode: 'view' | 'edit';
  nextMemoNumber: string;
  collections: string[];
  cloudUid?: string;
  onClose: () => void;
  onSave: (memo: Memo) => Promise<boolean | void> | boolean | void;
  onDelete?: (id: string) => void;
}

export function MemoModal({
  isOpen,
  memo,
  initialMode,
  nextMemoNumber,
  collections,
  cloudUid,
  onClose,
  onSave,
  onDelete,
}: MemoModalProps) {
  const [mode, setMode] = useState<'view' | 'edit'>(initialMode);
  const [title, setTitle] = useState('');
  const [collection, setCollection] = useState(collections[0] ?? 'Personal');
  const [activeTab, setActiveTab] = useState<'write' | 'voice'>('write');
  const [sourceType, setSourceType] = useState<'voice' | 'written'>('written');
  const [body, setBody] = useState('');
  const [colorId, setColorId] = useState<FolderColorId>('pink');
  const [tabLane, setTabLane] = useState<TabLane>(1);
  const [isPinned, setIsPinned] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [attachments, setAttachments] = useState<MemoAttachment[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | undefined>(undefined);
  const [durationSec, setDurationSec] = useState<number | undefined>(undefined);

  // Voice capture & save states
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveInterim, setLiveInterim] = useState('');
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [micMessage, setMicMessage] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [collectionMenuOpen, setCollectionMenuOpen] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const interimTranscriptRef = useRef('');
  const finalReceivedDuringStopRef = useRef('');
  const nativeSpeechCleanupRef = useRef<(() => void) | null>(null);
  const isTranscribingRef = useRef(false);
  const transcribedDuringRecRef = useRef(false);
  const bodyRef = useRef('');
  const elapsedRef = useRef(0);
  const draftMemoIdRef = useRef('');
  const collectionDropdownRef = useRef<HTMLDivElement>(null);
  const initKeyRef = useRef<string | null>(null);
  const dirtyAttachmentsRef = useRef(false);

  useEffect(() => {
    bodyRef.current = body;
  }, [body]);

  useEffect(() => {
    if (!isOpen) {
      initKeyRef.current = null;
      dirtyAttachmentsRef.current = false;
      return;
    }

    const currentKey = `${memo?.id ?? '__new__'}:${initialMode}`;
    if (initKeyRef.current === currentKey) {
      if (memo?.attachments && !dirtyAttachmentsRef.current) {
        setAttachments(memo.attachments);
      }
      if (memo?.audioUrl && !audioUrl) {
        setAudioUrl(memo.audioUrl);
      }
      return;
    }

    initKeyRef.current = currentKey;
    dirtyAttachmentsRef.current = false;
    draftMemoIdRef.current = memo?.id ?? `memo-${Date.now()}`;

    setMode(memo ? initialMode : 'edit');
    if (memo) {
      setTitle(memo.title);
      setCollection(memo.collection);
      setActiveTab(memo.sourceType === 'voice' ? 'voice' : 'write');
      setSourceType(memo.sourceType);
      setBody(memo.body);
      bodyRef.current = memo.body;
      setColorId(memo.colorId);
      setTabLane(memo.tabLane);
      setIsPinned(Boolean(memo.isPinned));
      setIsFavorite(Boolean(memo.isFavorite));
      setAttachments(memo.attachments ?? []);
      setAudioUrl(memo.audioUrl);
      setDurationSec(memo.durationSec);
    } else {
      const randomSwatch =
        SWATCH_LIST[Math.floor(Math.random() * SWATCH_LIST.length)]?.id ?? 'pink';
      const randomLane = (Math.floor(Math.random() * 4) as TabLane) ?? 1;
      setTitle('');
      setCollection(collections[0] ?? 'Personal');
      setActiveTab('write');
      setSourceType('written');
      setBody('');
      bodyRef.current = '';
      setColorId(randomSwatch);
      setTabLane(randomLane);
      setIsPinned(false);
      setIsFavorite(false);
      setAttachments([]);
      setAudioUrl(undefined);
      setDurationSec(undefined);
    }
    setLiveInterim('');
    interimTranscriptRef.current = '';
    setMicMessage(null);
    setPermissionDenied(false);
    setSaveError(null);
    setIsSaving(false);
    setRecordElapsed(0);
    setCollectionMenuOpen(false);
  }, [isOpen, memo, initialMode, collections]);

  useEffect(() => {
    if (!collectionMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        collectionDropdownRef.current &&
        !collectionDropdownRef.current.contains(e.target as Node)
      ) {
        setCollectionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [collectionMenuOpen]);

  const appendRecognizedText = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    interimTranscriptRef.current = '';
    setLiveInterim('');
    setSourceType('voice');
    transcribedDuringRecRef.current = true;
    const prev = bodyRef.current.trim();
    const next = prev ? `${prev} ${clean}` : clean;
    bodyRef.current = next;
    setBody(next);
  };

  const commitInterimTranscript = () => {
    const pending = interimTranscriptRef.current.trim();
    interimTranscriptRef.current = '';
    setLiveInterim('');
    if (pending) {
      appendRecognizedText(pending);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
  };

  const stopTranscription = async () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (Capacitor.isNativePlatform() && isTranscribingRef.current) {
      isTranscribingRef.current = false;
      setIsTranscribing(false);
      finalReceivedDuringStopRef.current = '';
      try {
        const res = await MemoSpeech.stopListening();
        const finalText = (res?.finalText || '').trim();
        if (finalText && finalText !== finalReceivedDuringStopRef.current) {
          appendRecognizedText(finalText);
        } else {
          commitInterimTranscript();
        }
      } catch {
        commitInterimTranscript();
      } finally {
        if (nativeSpeechCleanupRef.current) {
          nativeSpeechCleanupRef.current();
          nativeSpeechCleanupRef.current = null;
        }
      }
      return;
    }

    isTranscribingRef.current = false;
    commitInterimTranscript();
    if (nativeSpeechCleanupRef.current) {
      nativeSpeechCleanupRef.current();
      nativeSpeechCleanupRef.current = null;
    }
    setIsTranscribing(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopRecording();
      void stopTranscription();
    }
    return () => {
      stopRecording();
      void stopTranscription();
    };
  }, [isOpen]);

  const startWebOrNativeTranscription = async (
    options: { quietOnUnavailable?: boolean } = {}
  ) => {
    interimTranscriptRef.current = '';
    setLiveInterim('');
    setPermissionDenied(false);

    // On native Android APK, always use MemoSpeech (android.speech.SpeechRecognizer)
    if (Capacitor.isNativePlatform()) {
      try {
        const avail = await MemoSpeech.getSpeechAvailability().catch(() => ({
          available: true,
          permission: 'prompt',
        }));

        if (!avail.available && !options.quietOnUnavailable) {
          try {
            const dictated = await MemoSpeech.dictateOnce({
              lang: navigator.language || 'en-US',
            });
            const clean = (dictated.text || '').trim();
            if (clean) {
              appendRecognizedText(clean);
              setMicMessage('Speech transcribed into your memo.');
              return true;
            }
          } catch (err: unknown) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Speech recognition is unavailable on this device.';
            if (msg.toLowerCase().includes('permission')) {
              setPermissionDenied(true);
            }
            setMicMessage(msg);
          }
          return false;
        }

        if (nativeSpeechCleanupRef.current) {
          nativeSpeechCleanupRef.current();
          nativeSpeechCleanupRef.current = null;
        }

        const subResult = await MemoSpeech.addListener(
          'speechTranscript',
          ({ text, isFinal }) => {
            const clean = (text || '').trim();
            if (!clean) return;
            if (isFinal) {
              finalReceivedDuringStopRef.current = clean;
              appendRecognizedText(clean);
            } else {
              interimTranscriptRef.current = clean;
              setLiveInterim(clean);
            }
          }
        );

        const subError = await MemoSpeech.addListener(
          'speechError',
          ({ code, message }) => {
            commitInterimTranscript();
            isTranscribingRef.current = false;
            setIsTranscribing(false);
            if (code === 9) {
              setPermissionDenied(true);
            }
            if (!options.quietOnUnavailable && message) {
              setMicMessage(message);
            }
          }
        );

        nativeSpeechCleanupRef.current = () => {
          void subResult.remove();
          void subError.remove();
        };

        await MemoSpeech.startListening({ lang: navigator.language || 'en-US' });
        isTranscribingRef.current = true;
        setIsTranscribing(true);
        return true;
      } catch (err: unknown) {
        if (nativeSpeechCleanupRef.current) {
          nativeSpeechCleanupRef.current();
          nativeSpeechCleanupRef.current = null;
        }
        isTranscribingRef.current = false;
        setIsTranscribing(false);

        const errMsg = err instanceof Error ? err.message : '';
        const errCode =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';

        if (
          errCode === 'permission_denied' ||
          errMsg.toLowerCase().includes('permission')
        ) {
          setPermissionDenied(true);
          if (!options.quietOnUnavailable) {
            setMicMessage(
              'Microphone permission was denied. Allow microphone access in Settings or type your note in the Write tab.'
            );
          }
          return false;
        }

        if (!options.quietOnUnavailable) {
          try {
            const dictated = await MemoSpeech.dictateOnce({
              lang: navigator.language || 'en-US',
            });
            const clean = (dictated.text || '').trim();
            if (clean) {
              appendRecognizedText(clean);
              setMicMessage('Speech transcribed into your memo.');
              return true;
            }
            if (dictated.cancelled) {
              setMicMessage('Dictation was cancelled.');
              return false;
            }
          } catch (dictErr: unknown) {
            setMicMessage(
              dictErr instanceof Error
                ? dictErr.message
                : 'Speech recognition service is unavailable on this device.'
            );
          }
        }
        return false;
      }
    }

    // Web browser SpeechRecognition path
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = navigator.language || 'en-US';
        recognition.onresult = (event: SpeechRecognitionEventLike) => {
          let finalChunk = '';
          let interimChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const transcript = res[0]?.transcript || '';
            if (res.isFinal) {
              finalChunk += transcript + ' ';
            } else {
              interimChunk += transcript + ' ';
            }
          }
          interimTranscriptRef.current = interimChunk;
          setLiveInterim(interimChunk.trim());
          if (finalChunk.trim()) {
            appendRecognizedText(finalChunk);
          }
        };
        recognition.onend = () => {
          commitInterimTranscript();
          recognitionRef.current = null;
          isTranscribingRef.current = false;
          setIsTranscribing(false);
        };
        recognition.onerror = (ev) => {
          commitInterimTranscript();
          recognitionRef.current = null;
          isTranscribingRef.current = false;
          setIsTranscribing(false);
          if (!options.quietOnUnavailable) {
            if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
              setPermissionDenied(true);
              setMicMessage(
                'Microphone permission is blocked. Allow access in your browser settings.'
              );
            } else if (ev?.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
              setMicMessage(`Speech transcription stopped (${ev.error}).`);
            }
          }
        };
        recognition.start();
        recognitionRef.current = recognition;
        isTranscribingRef.current = true;
        setIsTranscribing(true);
        return true;
      } catch {
        // Fall through
      }
    }

    if (!options.quietOnUnavailable) {
      setMicMessage('Live speech recognition is not supported on this browser.');
    }
    return false;
  };

  const persistRecordedAudioBlob = async (blob: Blob) => {
    const targetId = memo?.id ?? draftMemoIdRef.current;
    const mediaKey = cloudUid ? `u-${cloudUid}-voice-${targetId}` : `local-voice-${targetId}`;

    // Always persist raw audio in IndexedDB so local playback survives restarts immediately
    const localUri = await saveLocalMediaBlob(mediaKey, blob, blob.type || 'audio/webm');
    let durableUrl = localUri;

    try {
      const dataUrl = await blobToDataUrl(blob);
      if (dataUrl.length <= MAX_INLINE_DATA_URL_CHARS) {
        durableUrl = dataUrl;
      } else if (cloudUid) {
        const { downloadUrl } = await uploadMediaToCloudStorage(
          cloudUid,
          targetId,
          'voice-audio.webm',
          blob,
          blob.type || 'audio/webm'
        );
        if (downloadUrl) {
          durableUrl = downloadUrl;
        }
      }
    } catch {
      // Keep IndexedDB localUri fallback
    }

    setAudioUrl(durableUrl);
    const voiceAtt: MemoAttachment = {
      id: `voice-audio-${targetId}`,
      type: 'audio',
      name: 'Voice recording.webm',
      url: durableUrl,
      sizeBytes: blob.size,
      mimeType: blob.type || 'audio/webm',
    };
    dirtyAttachmentsRef.current = true;
    setAttachments((prev) => [
      ...prev.filter((a) => a.type !== 'audio'),
      voiceAtt,
    ]);
  };

  const startRecording = async () => {
    setMicMessage(null);
    setPermissionDenied(false);

    if (isTranscribingRef.current) {
      await stopTranscription();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      elapsedRef.current = 0;
      transcribedDuringRecRef.current = false;
      setRecordElapsed(0);

      // On Android native, Android SpeechRecognizer and WebView getUserMedia contend for the mic.
      // Only run concurrent Web SpeechRecognition when on a desktop/mobile browser.
      if (!Capacitor.isNativePlatform()) {
        await startWebOrNativeTranscription({ quietOnUnavailable: true });
      } else {
        setMicMessage(
          'Recording audio. Tap Stop when finished, then tap Live transcription to dictate notes.'
        );
      }

      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function' &&
        MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : undefined;
      const recorder = preferredMime
        ? new MediaRecorder(stream, {
            mimeType: preferredMime,
            audioBitsPerSecond: 24000,
          })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        void (async () => {
          await stopTranscription();
          if (chunksRef.current.length > 0) {
            const blob = new Blob(chunksRef.current, {
              type: recorder.mimeType || 'audio/webm',
            });
            const dur = Math.max(1, elapsedRef.current);
            setDurationSec(dur);
            setSourceType('voice');

            await persistRecordedAudioBlob(blob);

            if (transcribedDuringRecRef.current && bodyRef.current.trim().length > 0) {
              setMicMessage('Audio saved and speech transcribed below.');
            } else {
              setMicMessage(
                'Audio saved. Tap "Live transcription" below to speak and capture text.'
              );
            }
          }
        })();
      };
      recorder.start(500);

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setRecordElapsed(elapsedRef.current);
      }, 1000);

      setIsRecording(true);
    } catch {
      if (Capacitor.isNativePlatform()) {
        setPermissionDenied(true);
      }
      setMicMessage(
        'Microphone access was denied or unavailable. You can still type in the Write tab.'
      );
    }
  };

  const toggleLiveTranscription = async () => {
    if (isTranscribingRef.current) {
      await stopTranscription();
      if (bodyRef.current.trim().length > 0) {
        setMicMessage('Transcription stopped and saved to your note.');
      }
      return;
    }

    // Free microphone if audio recorder is active so Android SpeechRecognizer can bind cleanly
    if (isRecording) {
      stopRecording();
    }

    setMicMessage(null);
    const started = await startWebOrNativeTranscription({ quietOnUnavailable: false });
    if (started) {
      setMicMessage('Listening — speak clearly. Recognized words appear live below.');
    }
  };

  const buildUpdatedMemo = (overrides?: Partial<Memo>): Memo => ({
    id: memo?.id ?? (draftMemoIdRef.current || `memo-${Date.now()}`),
    memoNumber: memo?.memoNumber ?? nextMemoNumber,
    title: title.trim() || 'Untitled memo',
    date: memo?.date ?? formatTodayDisplay(),
    createdAt: memo?.createdAt ?? Date.now(),
    collection,
    sourceType,
    durationSec,
    body: bodyRef.current.trim(),
    colorId,
    tabLane,
    isPinned,
    isFavorite,
    attachments,
    audioUrl,
    ...overrides,
  });

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSaving) return;
    if (isRecording) stopRecording();
    if (isTranscribingRef.current) {
      await stopTranscription();
    }

    setSaveError(null);
    setIsSaving(true);
    try {
      const ok = await onSave(buildUpdatedMemo());
      if (ok === false) {
        setSaveError('Could not save this memo right now. Your text is still here — please try again.');
        return;
      }
      onClose();
    } catch {
      setSaveError('Could not save this memo right now. Your text is still here — please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickTogglePin = () => {
    const next = !isPinned;
    setIsPinned(next);
    if (memo && mode === 'view') {
      void onSave(buildUpdatedMemo({ isPinned: next }));
    }
  };

  const handleQuickToggleFavorite = () => {
    const next = !isFavorite;
    setIsFavorite(next);
    if (memo && mode === 'view') {
      void onSave(buildUpdatedMemo({ isFavorite: next }));
    }
  };

  const handleQuickAddAttachment = (att: MemoAttachment) => {
    dirtyAttachmentsRef.current = true;
    const nextAtts = [...attachments, att];
    setAttachments(nextAtts);
    if (memo && mode === 'view') {
      void onSave(buildUpdatedMemo({ attachments: nextAtts }));
    }
  };

  const handleQuickRemoveAttachment = (attId: string) => {
    dirtyAttachmentsRef.current = true;
    const nextAtts = attachments.filter((a) => a.id !== attId);
    setAttachments(nextAtts);
    if (memo && mode === 'view') {
      void onSave(buildUpdatedMemo({ attachments: nextAtts }));
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (mode === 'edit' && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useBackButtonHandler(isOpen, () => {
    if (isSaving) {
      return true;
    }
    if (collectionMenuOpen) {
      setCollectionMenuOpen(false);
      return true;
    }
    if (memo && initialMode === 'view' && mode === 'edit') {
      setMode('view');
      return true;
    }
    onClose();
    return true;
  });

  if (!isOpen) return null;

  const activeSwatch = FOLDER_SWATCHES[colorId] ?? FOLDER_SWATCHES.pink;
  const visibleAttachments = attachments.filter((a) => a.type !== 'audio');
  const currentMemoId = memo?.id ?? draftMemoIdRef.current;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#251b21]/65 backdrop-blur-[5px] grid place-items-center p-3 sm:p-5"
      onClick={onClose}
    >
      <section
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[620px] max-h-[92vh] overflow-y-auto bg-[#fffaf9] dark:bg-[#282229] text-[#201a1d] dark:text-[#f6eaf0] rounded-[15px] shadow-[0_25px_90px_rgba(26,16,25,0.29)] overflow-x-hidden"
      >
        {mode === 'view' && memo ? (
          <div>
            <div
              style={{ backgroundColor: activeSwatch.bg, color: activeSwatch.inkPrimary }}
              className="p-6 sm:p-7 pb-6"
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div
                  style={{ color: activeSwatch.inkMuted }}
                  className="font-mono text-[11px] tracking-[0.7px] uppercase flex items-center gap-2"
                >
                  <span>{memo.memoNumber}</span>
                  <span>·</span>
                  <span>{memo.date}</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleQuickTogglePin}
                    aria-pressed={isPinned}
                    style={{ color: activeSwatch.inkPrimary }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      isPinned ? 'bg-black/15' : 'bg-black/5 hover:bg-black/10'
                    }`}
                  >
                    <Pin className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
                    <span>{isPinned ? 'Pinned' : 'Pin'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleQuickToggleFavorite}
                    aria-pressed={isFavorite}
                    style={{ color: activeSwatch.inkPrimary }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      isFavorite ? 'bg-black/15' : 'bg-black/5 hover:bg-black/10'
                    }`}
                  >
                    <Heart className={`w-3 h-3 ${isFavorite ? 'fill-current' : ''}`} />
                    <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('edit')}
                    style={{ color: activeSwatch.inkPrimary }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium bg-black/5 hover:bg-black/10 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close memo"
                    style={{ color: activeSwatch.inkPrimary }}
                    className="w-8 h-8 rounded-full bg-black/8 flex items-center justify-center hover:bg-black/15 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <h2 className="text-2xl sm:text-[28px] font-bold tracking-[-0.8px] leading-tight">
                {title}
              </h2>

              <div
                style={{ color: activeSwatch.inkMuted }}
                className="mt-2 font-mono text-[11px] flex items-center gap-2"
              >
                <span>✳ {collection}</span>
                <span>·</span>
                <span>{sourceType === 'voice' ? 'Voice note' : 'Written note'}</span>
                {durationSec ? (
                  <>
                    <span>·</span>
                    <span>{formatDuration(durationSec)}</span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="p-6 sm:p-7 space-y-6">
              {audioUrl && (
                <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#fbf3f4] dark:bg-[#302830] border border-[#eadde1] dark:border-[#51424d]">
                  <Volume2 className="w-4 h-4 text-[#8e6575] shrink-0" />
                  <ResolvedAudioPlayer src={audioUrl} className="w-full h-9" />
                </div>
              )}

              <div className="text-[15px] leading-[1.7] text-[#382b31] dark:text-[#f4eaf0] whitespace-pre-line">
                {body || 'No written content yet.'}
              </div>

              <div className="pt-4 border-t border-[#eadde1] dark:border-[#42353e] space-y-2.5">
                <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase">
                  Attachments{' '}
                  {visibleAttachments.length > 0 ? `(${visibleAttachments.length})` : ''}
                </div>
                <AttachmentList
                  attachments={visibleAttachments}
                  cloudContext={
                    cloudUid ? { uid: cloudUid, memoId: currentMemoId } : undefined
                  }
                  onAddAttachment={handleQuickAddAttachment}
                  onRemoveAttachment={handleQuickRemoveAttachment}
                />
              </div>

              <div className="pt-4 border-t border-[#eadde1] dark:border-[#42353e] flex items-center justify-between gap-3">
                {onDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(memo.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[7px] text-[11px] font-semibold text-[#b5476d] hover:bg-[#f4eaed] dark:hover:bg-[#3a2a33] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete memo</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[7px] bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit memo</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-[30px]">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase">
                  {memo ? 'EDIT ENTRY' : 'NEW ENTRY'}
                  <span className="ml-2.5 text-[#d18ba3]">
                    {memo ? memo.memoNumber : nextMemoNumber}
                  </span>
                </div>
                <h2 className="text-[26px] sm:text-[29px] font-bold tracking-[-1px] mt-1.5 leading-tight">
                  {memo ? 'Refine that thought.' : 'Catch that thought.'}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPinned((v) => !v)}
                  aria-pressed={isPinned}
                  title={isPinned ? 'Unpin memo' : 'Pin memo'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    isPinned
                      ? 'bg-[#282128] text-white dark:bg-[#f1dce3] dark:text-[#282128]'
                      : 'bg-[#f4e8eb] dark:bg-[#362c36] text-[#826c76] dark:text-[#c7b3bd] hover:opacity-85'
                  }`}
                >
                  <Pin className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
                  <span>{isPinned ? 'Pinned' : 'Pin'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFavorite((v) => !v)}
                  aria-pressed={isFavorite}
                  title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    isFavorite
                      ? 'bg-[#f1dce3] text-[#a84f70] dark:bg-[#49333f] dark:text-[#f2c4d6]'
                      : 'bg-[#f4e8eb] dark:bg-[#362c36] text-[#826c76] dark:text-[#c7b3bd] hover:opacity-85'
                  }`}
                >
                  <Heart className={`w-3 h-3 ${isFavorite ? 'fill-current' : ''}`} />
                  <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-full bg-[#f4e8eb] dark:bg-[#362c36] text-[#826c76] dark:text-[#c7b3bd] flex items-center justify-center hover:opacity-80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label
                  htmlFor="memo-title"
                  className="block font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase mb-2"
                >
                  Give it a name
                </label>
                <input
                  id="memo-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="A thought worth keeping…"
                  maxLength={120}
                  className="w-full px-3.5 py-3 rounded-[8px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[16px] text-[#382b31] dark:text-[#f4eaf0] focus:outline-none focus:border-[#d18aa3] focus:ring-3 focus:ring-[#d18aa3]/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div ref={collectionDropdownRef} className="relative">
                  <div className="block font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase mb-2">
                    Collection
                  </div>
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={collectionMenuOpen}
                    onClick={() => setCollectionMenuOpen((v) => !v)}
                    className="w-full px-3.5 py-3 rounded-[8px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[13px] text-[#382b31] dark:text-[#f4eaf0] flex items-center justify-between gap-2 focus:outline-none focus:border-[#d18aa3] cursor-pointer"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="w-2 h-2 rounded-[3px] bg-[#d68ba5] shrink-0" />
                      <span className="truncate">{collection}</span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#9c8991] shrink-0 transition-transform duration-150 ${
                        collectionMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {collectionMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Choose collection"
                      className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-[10px] border border-[#eadde1] dark:border-[#51424d] bg-[#fffaf9] dark:bg-[#302830] shadow-[0_14px_34px_rgba(32,26,29,0.14)] py-1.5 max-h-52 overflow-y-auto"
                    >
                      {collections.map((c, idx) => {
                        const isSelected = c === collection;
                        const dotPalette = ['#d68ba5', '#8fa8a7', '#d99e75', '#9c96c9'];
                        const dot = dotPalette[idx % dotPalette.length];
                        return (
                          <button
                            key={c}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setCollection(c);
                              setCollectionMenuOpen(false);
                            }}
                            className={`w-full px-3.5 py-2.5 text-left text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#f1dce3] dark:bg-[#49333f] text-[#382b31] dark:text-[#f6eaf0] font-semibold'
                                : 'text-[#5b4d53] dark:text-[#d8c6cf] hover:bg-[#f7e9ed] dark:hover:bg-[#3a2f39]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 truncate">
                              <span
                                style={{ backgroundColor: dot }}
                                className="w-2 h-2 rounded-[3px] shrink-0"
                              />
                              <span className="truncate">{c}</span>
                            </span>
                            {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <div className="block font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase mb-2">
                    Card color
                  </div>
                  <div className="flex items-center gap-2 h-[44px]">
                    {SWATCH_LIST.map((swatch) => {
                      const selected = swatch.id === colorId;
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          onClick={() => setColorId(swatch.id)}
                          title={swatch.name}
                          aria-label={swatch.name}
                          style={{ backgroundColor: swatch.bg }}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center transition-transform cursor-pointer border ${
                            selected
                              ? 'border-[#201a1d] dark:border-white scale-110'
                              : 'border-black/10 hover:scale-105'
                          }`}
                        >
                          {selected && (
                            <Check
                              style={{ color: swatch.inkPrimary }}
                              className="w-3.5 h-3.5"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex gap-1.5 border-b border-[#eadde1] dark:border-[#42353e] pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('write')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'write'
                      ? 'text-[#a84f70] dark:text-[#f2c4d6] border-[#d77e9c]'
                      : 'text-[#9c8991] border-transparent hover:text-[#382b31] dark:hover:text-[#f4eaf0]'
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Write</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('voice')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'voice'
                      ? 'text-[#a84f70] dark:text-[#f2c4d6] border-[#d77e9c]'
                      : 'text-[#9c8991] border-transparent hover:text-[#382b31] dark:hover:text-[#f4eaf0]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Voice note</span>
                </button>
              </div>

              {activeTab === 'write' ? (
                <div>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Start anywhere. A messy thought is still a thought…"
                    rows={6}
                    maxLength={20000}
                    className="w-full p-3.5 rounded-[8px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[13.5px] leading-[1.6] text-[#382b31] dark:text-[#f4eaf0] focus:outline-none focus:border-[#d18aa3] focus:ring-3 focus:ring-[#d18aa3]/15 resize-y"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="bg-[#f7e9ed] dark:bg-[#352b34] rounded-[10px] p-4 flex items-center gap-3.5">
                    <div
                      className={`w-[43px] h-[43px] rounded-full grid place-items-center text-white shrink-0 ${
                        isRecording || isTranscribing ? 'bg-[#c93b2b]' : 'bg-[#df8eaa]'
                      }`}
                    >
                      <Mic className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <strong className="block text-[13px] font-semibold">
                        {isRecording
                          ? 'Recording voice audio…'
                          : isTranscribing
                          ? 'Listening for speech…'
                          : 'Ready when you are'}
                      </strong>
                      <p className="text-[11px] text-[#967e88] dark:text-[#bba7b0] mt-0.5">
                        Record persistent voice audio or dictate speech into live text.
                      </p>
                    </div>
                    <span className="ml-auto font-mono text-xs text-[#8e6575] dark:text-[#e0c4d0] shrink-0">
                      {formatDuration(isRecording ? recordElapsed : durationSec ?? 0)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={startRecording}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[7px] bg-[#d66f91] text-white text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>{audioUrl ? 'Record again' : 'Start recording'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[7px] bg-[#c93b2b] text-white text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop recording</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void toggleLiveTranscription()}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[7px] text-[11px] font-semibold transition-opacity cursor-pointer ${
                        isTranscribing
                          ? 'bg-[#282128] text-white dark:bg-[#f1dce3] dark:text-[#282128]'
                          : 'bg-[#f2e7eb] dark:bg-[#392e38] text-[#865d6d] dark:text-[#e3ced6] hover:opacity-85'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {isTranscribing ? 'Stop transcription' : 'Live transcription'}
                      </span>
                    </button>

                    {permissionDenied && Capacitor.isNativePlatform() && (
                      <button
                        type="button"
                        onClick={() => void MemoSpeech.openAppSettings()}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-[7px] border border-[#eadde1] dark:border-[#51424d] text-[11px] font-semibold text-[#865d6d] dark:text-[#e3ced6] hover:opacity-85 cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Open app settings</span>
                      </button>
                    )}
                  </div>

                  {micMessage && (
                    <p className="text-[11px] text-[#8e6575] dark:text-[#d1bcc5]">
                      {micMessage}
                    </p>
                  )}

                  {(isTranscribing || liveInterim || body.trim().length > 0) && (
                    <div className="p-3 rounded-[9px] bg-white dark:bg-[#302830] border border-[#eadde1] dark:border-[#51424d] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[9.5px] tracking-[1.2px] uppercase text-[#a28f97]">
                          {isTranscribing ? 'Live transcript' : 'Captured transcript'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('write')}
                          className="text-[11px] font-medium text-[#b56380] hover:underline cursor-pointer"
                        >
                          Edit in Write tab
                        </button>
                      </div>
                      <p className="text-[13px] leading-relaxed text-[#382b31] dark:text-[#f4eaf0] whitespace-pre-line">
                        {body.trim()}
                        {liveInterim ? (
                          <span className="italic text-[#9c8991]">
                            {body.trim() ? ` ${liveInterim}` : liveInterim}
                          </span>
                        ) : !body.trim() ? (
                          <span className="text-[#b4a6ac]">Listening for words…</span>
                        ) : null}
                      </p>
                    </div>
                  )}

                  {audioUrl && (
                    <div className="flex items-center gap-2.5 pt-1">
                      <Volume2 className="w-4 h-4 text-[#8e6575] shrink-0" />
                      <ResolvedAudioPlayer src={audioUrl} className="w-full h-9" />
                    </div>
                  )}

                  <p className="text-[10px] text-[#a18d96] leading-relaxed">
                    Voice recordings and transcribed text persist across restarts; shorter audio notes also sync across your signed-in devices.
                  </p>
                </div>
              )}

              <div className="pt-1 space-y-2">
                <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase">
                  Attachments (Links, Images & Files)
                </div>
                <AttachmentList
                  attachments={visibleAttachments}
                  cloudContext={
                    cloudUid ? { uid: cloudUid, memoId: currentMemoId } : undefined
                  }
                  onAddAttachment={(att) => {
                    dirtyAttachmentsRef.current = true;
                    setAttachments((prev) => [...prev, att]);
                  }}
                  onRemoveAttachment={(attId) => {
                    dirtyAttachmentsRef.current = true;
                    setAttachments((prev) => prev.filter((a) => a.id !== attId));
                  }}
                />
              </div>

              {saveError && (
                <p
                  role="alert"
                  className="p-3 rounded-lg bg-[#f9eaef] dark:bg-[#3b2530] text-xs text-[#a1355b] dark:text-[#f3b6cb]"
                >
                  {saveError}
                </p>
              )}

              <div className="pt-4 mt-2 border-t border-[#eadde1] dark:border-[#42353e] flex items-center justify-end gap-2.5">
                {memo && onDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(memo.id);
                      onClose();
                    }}
                    className="mr-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-[7px] text-[11px] font-semibold text-[#b5476d] hover:bg-[#f4eaed] dark:hover:bg-[#3a2a33] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                ) : (
                  <span className="mr-auto font-mono text-[10px] text-[#b19fa6] hidden sm:inline">
                    ⌘ ↵ to save
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (memo && initialMode === 'view') {
                      setMode('view');
                    } else {
                      onClose();
                    }
                  }}
                  disabled={isSaving}
                  className="px-3.5 py-2.5 rounded-[7px] bg-[#f4eaed] dark:bg-[#392e38] text-[#806d75] dark:text-[#d2bec6] text-[11px] font-semibold hover:opacity-85 cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2.5 rounded-[7px] bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-[11px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {isSaving ? 'Saving…' : 'Save memo ↗'}
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
