import React, { useState } from 'react';
import {
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  User,
} from 'firebase/auth';
import { AlertTriangle, Eye, EyeOff, Trash2, X } from 'lucide-react';
import { clearLocalMediaByPrefix } from '../services/mediaStore';
import { deleteAllUserCloudData } from '../services/memoStore';
import { useBackButtonHandler } from '../utils/modalBackStack';
import { mapAuthError } from './AuthScreen';

interface DeleteAccountModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteAccountModal({
  isOpen,
  user,
  onClose,
  onDeleted,
}: DeleteAccountModalProps) {
  const [confirmWord, setConfirmWord] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useBackButtonHandler(isOpen && Boolean(user), () => {
    if (deleting) {
      return true;
    }
    onClose();
    return true;
  });

  if (!isOpen || !user) return null;

  const isConfirmed = confirmWord.trim().toUpperCase() === 'DELETE';

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmed) {
      setErrorMsg('Please type DELETE to confirm permanent account removal.');
      return;
    }
    if (!user.email || !password) {
      setErrorMsg('Enter your current password to verify your identity.');
      return;
    }

    setDeleting(true);
    setErrorMsg(null);

    try {
      const credential = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, credential);

      if (user.emailVerified) {
        const cleanup = await deleteAllUserCloudData(user.uid);
        if (cleanup.incomplete) {
          const count = cleanup.failedStorageDeletes.length;
          const firstFailure = cleanup.failedStorageDeletes[0];
          const reason = firstFailure?.code ? ` (${firstFailure.code})` : '';
          setErrorMsg(
            `Account deletion paused to avoid leaving orphaned cloud files: ${count} attached cloud file${count === 1 ? '' : 's'} could not be deleted${reason}. Your account is still active — please check your connection and retry.`
          );
          return;
        }
      }

      await clearLocalMediaByPrefix(`u-${user.uid}-`);
      await deleteUser(user);

      setConfirmWord('');
      setPassword('');
      onDeleted();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Delete Memo Studio account"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#251b21]/65 backdrop-blur-xs"
      onClick={() => !deleting && onClose()}
    >
      <div
        className="w-full max-w-[440px] bg-[#fffaf9] dark:bg-[#211d21] border border-[#eadde1] dark:border-[#42353e] rounded-2xl p-6 shadow-2xl space-y-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={deleting}
          aria-label="Close"
          className="absolute right-4 top-4 p-1.5 rounded-lg text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-white cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f9eaef] dark:bg-[#3b2530] text-[#b5476d] dark:text-[#f3b6cb] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#201a1d] dark:text-[#f5eaf0]">
              Delete account permanently
            </h2>
            <p className="text-xs text-[#8c7c83] mt-1 leading-relaxed">
              This permanently removes <strong>{user.email}</strong>, all synced memos,
              collections, audio notes, and attachments. This cannot be undone.
            </p>
          </div>
        </div>

        <form onSubmit={handleDeleteAccount} className="space-y-3 pt-1">
          <div>
            <label
              htmlFor="delete-confirm-password"
              className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1.5"
            >
              Current Password
            </label>
            <div className="relative">
              <input
                id="delete-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full h-[42px] pl-3.5 pr-10 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-xs text-[#201a1d] dark:text-[#f5eaf0] focus:outline-none focus:border-[#d18aa3]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#9c8991] hover:text-[#201a1d] dark:hover:text-white cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="delete-confirm-word"
              className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1.5"
            >
              Type DELETE to confirm
            </label>
            <input
              id="delete-confirm-word"
              type="text"
              required
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder="DELETE"
              className="w-full h-[42px] px-3.5 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-xs text-[#201a1d] dark:text-[#f5eaf0] focus:outline-none focus:border-[#d18aa3]"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="p-3 rounded-lg bg-[#f9eaef] dark:bg-[#3b2530] text-xs text-[#a1355b] dark:text-[#f3b6cb] leading-relaxed"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="px-4 py-2.5 rounded-[8px] border border-[#eadde1] dark:border-[#51424d] text-xs font-semibold text-[#6d5c64] dark:text-[#d1bcc5] hover:bg-[#f4eaed]/60 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleting || !isConfirmed || !password}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[8px] bg-[#b5375f] text-white text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Deleting account…' : 'Delete forever'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
