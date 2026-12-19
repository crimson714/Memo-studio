import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Lock, ShieldCheck, X } from 'lucide-react';
import { useBackButtonHandler } from '../utils/modalBackStack';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PrivacyPolicyModal({ isOpen, onClose }: PrivacyPolicyModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useBackButtonHandler(isOpen, () => {
    onClose();
    return true;
  });

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Memo Studio Privacy Policy"
      className="fixed inset-0 z-[80] bg-[#251b21]/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#fffaf9] dark:bg-[#282229] text-[#201a1d] dark:text-[#f6eaf0] rounded-[16px] shadow-2xl border border-[#eadde1] dark:border-[#42353e] p-6 sm:p-8 space-y-6 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 w-8 h-8 rounded-full bg-[#f4e8eb] dark:bg-[#362c36] text-[#826c76] dark:text-[#c7b3bd] flex items-center justify-center hover:opacity-80 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f1dce3] dark:bg-[#49333f] text-[#a84f70] dark:text-[#f2c4d6] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="font-mono text-[10px] tracking-[1.5px] text-[#a28f97] uppercase">
              DATA PRIVACY &amp; SECURITY
            </div>
            <h2 className="text-xl font-bold tracking-tight">Privacy Policy</h2>
          </div>
        </div>

        <div className="space-y-4 text-[13.5px] leading-relaxed text-[#382b31] dark:text-[#f4eaf0]">
          <p>
            Memo Studio(&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) is dedicated to protecting your privacy. This Privacy Policy outlines how we collect, use, and protect your information.
          </p>

          <h3 className="text-sm font-bold tracking-wide uppercase text-[#a28f97] pt-2">
            1. Information We Collect
          </h3>
          <p>
            We collect only what is needed for your studio: email/password authentication credentials, your memos, collections, pins, favorites, voice recordings, and file attachments.
          </p>

          <h3 className="text-sm font-bold tracking-wide uppercase text-[#a28f97] pt-2">
            2. Microphone Permissions
          </h3>
          <p>
            Microphone access is used strictly when you initiate voice recording or live speech transcription. Audio is processed on your device and saved locally or to your private cloud storage.
          </p>

          <h3 className="text-sm font-bold tracking-wide uppercase text-[#a28f97] pt-2">
            3. Data Storage &amp; Synchronisation
          </h3>
          <p>
            Data is stored securely via Google Firebase with encrypted transmission. You can use local device mode without an account, or sign in to sync across your devices.
          </p>

          <h3 className="text-sm font-bold tracking-wide uppercase text-[#a28f97] pt-2">
            4. Account Deletion &amp; Data Control
          </h3>
          <p>
            You have full control. You can permanently delete your account and all associated memos and attachments at any time directly within the app.
          </p>

          <div className="pt-2 flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#fbf3f4] dark:bg-[#302830] border border-[#eadde1] dark:border-[#51424d]">
            <div className="flex items-center gap-2 text-xs font-medium">
              <Lock className="w-4 h-4 text-[#a84f70]" />
              <span>Public Policy URL for Google Play Console</span>
            </div>
            <a
              href="/privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#b5476d] hover:underline"
            >
              <span>View web page</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="pt-4 border-t border-[#eadde1] dark:border-[#42353e] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[8px] bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
