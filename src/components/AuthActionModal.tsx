import React, { useState, useEffect } from 'react';
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { CheckCircle2, Eye, EyeOff, KeyRound, MailCheck, X } from 'lucide-react';
import { auth } from '../firebase';
import { useBackButtonHandler } from '../utils/modalBackStack';

interface AuthActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'verifyEmail' | 'resetPassword' | null;
  initialCode?: string | null;
  onSuccess?: (message: string) => void;
}

export function parseFirebaseActionUrl(rawInput: string): {
  mode: string | null;
  oobCode: string | null;
} {
  const input = rawInput.trim();
  if (!input) return { mode: null, oobCode: null };

  try {
    // If it's a full URL
    if (input.startsWith('http://') || input.startsWith('https://') || input.startsWith('memostudio://')) {
      const url = new URL(input);
      const mode = url.searchParams.get('mode') || null;
      const oobCode = url.searchParams.get('oobCode') || null;
      if (oobCode) return { mode, oobCode };
    }
  } catch {
    // Not a valid URL, treat as query string or code
  }

  // Check query string style (e.g. ?mode=verifyEmail&oobCode=XYZ or mode=verifyEmail&oobCode=XYZ)
  if (input.includes('oobCode=')) {
    const searchPart = input.startsWith('?') ? input.slice(1) : input;
    const params = new URLSearchParams(searchPart);
    const mode = params.get('mode') || null;
    const oobCode = params.get('oobCode') || null;
    if (oobCode) return { mode, oobCode };
  }

  // Assume raw action code
  return { mode: null, oobCode: input };
}

export function AuthActionModal({
  isOpen,
  onClose,
  initialMode,
  initialCode,
  onSuccess,
}: AuthActionModalProps) {
  const [rawInput, setRawInput] = useState(initialCode || '');
  const [activeAction, setActiveAction] = useState<'verify' | 'reset'>(
    initialMode === 'resetPassword' ? 'reset' : 'verify'
  );
  const [resolvedEmail, setResolvedEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    code?: string;
  } | null>(null);

  useEffect(() => {
    if (initialCode) {
      setRawInput(initialCode);
      if (initialMode === 'resetPassword') {
        setActiveAction('reset');
        void handleVerifyResetCode(initialCode);
      } else if (initialMode === 'verifyEmail') {
        setActiveAction('verify');
        void handleApplyVerification(initialCode);
      }
    }
  }, [initialCode, initialMode]);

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

  const handleApplyVerification = async (codeToUse?: string) => {
    const parsed = parseFirebaseActionUrl(codeToUse || rawInput);
    const code = parsed.oobCode;
    if (!code) {
      setStatusMessage({
        type: 'error',
        text: 'Please paste your verification link or code.',
      });
      return;
    }

    setLoading(true);
    setStatusMessage(null);

    try {
      await applyActionCode(auth, code);
      if (auth.currentUser) {
        await auth.currentUser.reload();
      }
      setStatusMessage({
        type: 'success',
        text: 'Email verified successfully! Your account is verified and ready.',
      });
      if (onSuccess) {
        onSuccess('Email verified successfully! You can now access your studio.');
      }
    } catch (err: unknown) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'unknown';
      let message = 'Could not verify email with this code.';
      if (errCode === 'auth/invalid-action-code') {
        message = 'This verification link is invalid or has already been used. If your account is already verified, you can sign in directly.';
      } else if (errCode === 'auth/expired-action-code') {
        message = 'This verification link has expired. Please request a new verification email.';
      }
      setStatusMessage({ type: 'error', text: message, code: errCode });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetCode = async (codeToUse?: string) => {
    const parsed = parseFirebaseActionUrl(codeToUse || rawInput);
    const code = parsed.oobCode;
    if (!code) {
      setStatusMessage({
        type: 'error',
        text: 'Please paste your password reset link or code.',
      });
      return;
    }

    setLoading(true);
    setStatusMessage(null);

    try {
      const email = await verifyPasswordResetCode(auth, code);
      setResolvedEmail(email);
      setActiveAction('reset');
      setStatusMessage({
        type: 'success',
        text: `Reset code verified for ${email}. Enter your new password below.`,
      });
    } catch (err: unknown) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'unknown';
      let message = 'Could not verify password reset code.';
      if (errCode === 'auth/invalid-action-code') {
        message = 'This password reset link is invalid or has already been used. Please request a fresh reset link from the login screen.';
      } else if (errCode === 'auth/expired-action-code') {
        message = 'This password reset link has expired. Please request a fresh reset link from the login screen.';
      }
      setStatusMessage({ type: 'error', text: message, code: errCode });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFirebaseActionUrl(rawInput);
    const code = parsed.oobCode;
    if (!code) {
      setStatusMessage({
        type: 'error',
        text: 'Missing reset code. Please paste the reset link from your email.',
      });
      return;
    }

    if (newPassword.length < 6) {
      setStatusMessage({
        type: 'error',
        text: 'New password must be at least 6 characters long.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setStatusMessage({
        type: 'error',
        text: 'Passwords do not match. Please verify both fields.',
      });
      return;
    }

    setLoading(true);
    setStatusMessage(null);

    try {
      await confirmPasswordReset(auth, code, newPassword);
      setStatusMessage({
        type: 'success',
        text: 'Password updated successfully! You can now sign in with your new password.',
      });
      if (onSuccess) {
        onSuccess('Password updated successfully! You can now sign in.');
      }
    } catch (err: unknown) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'unknown';
      let message = 'Could not update password.';
      if (errCode === 'auth/invalid-action-code') {
        message = 'The reset link is invalid or was already used. Please request a fresh reset link.';
      } else if (errCode === 'auth/expired-action-code') {
        message = 'The reset link has expired. Please request a fresh reset link.';
      } else if (errCode === 'auth/weak-password') {
        message = 'Please choose a stronger password with at least 6 characters.';
      }
      setStatusMessage({ type: 'error', text: message, code: errCode });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Email link & action code helper"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#251b21]/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-[480px] bg-[#fffaf9] dark:bg-[#211d21] border border-[#eadde1] dark:border-[#42353e] rounded-2xl p-6 shadow-2xl relative space-y-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 p-1.5 rounded-lg text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#f1dce3] dark:bg-[#49333f] text-[#a84f70] dark:text-[#f2c4d6] flex items-center justify-center shrink-0">
            {activeAction === 'verify' ? (
              <MailCheck className="w-4 h-4" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-[#201a1d] dark:text-[#f5eaf0]">
              {activeAction === 'verify' ? 'Verify Email' : 'Reset Password'}
            </h2>
            <p className="text-[11px] text-[#8c7c83]">
              Paste the link or code from your Firebase email
            </p>
          </div>
        </div>

        {/* Tab switcher */}
        <div className="grid grid-cols-2 p-1 rounded-lg bg-[#f4eaed] dark:bg-[#2d252c]">
          <button
            type="button"
            onClick={() => {
              setActiveAction('verify');
              setStatusMessage(null);
            }}
            className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
              activeAction === 'verify'
                ? 'bg-white dark:bg-[#3a2f39] text-[#201a1d] dark:text-[#f5eaf0] shadow-xs'
                : 'text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-white'
            }`}
          >
            Email Verification
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveAction('reset');
              setStatusMessage(null);
            }}
            className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
              activeAction === 'reset'
                ? 'bg-white dark:bg-[#3a2f39] text-[#201a1d] dark:text-[#f5eaf0] shadow-xs'
                : 'text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-white'
            }`}
          >
            Password Reset
          </button>
        </div>

        {/* Link / Code Input */}
        <div>
          <label
            htmlFor="action-link-input"
            className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1"
          >
            Email link or action code
          </label>
          <textarea
            id="action-link-input"
            rows={2}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="Paste link: https://celtic-potential-l6t0w.firebaseapp.com/__/auth/action?..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[#201a1d] dark:text-[#f5eaf0] placeholder:text-[#b4a6ac] focus:outline-none focus:border-[#d18aa3]"
          />
        </div>

        {/* Action button if verification */}
        {activeAction === 'verify' && (
          <button
            type="button"
            onClick={() => void handleApplyVerification()}
            disabled={loading || !rawInput.trim()}
            className="w-full h-[42px] rounded-lg bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? 'Verifying email…' : 'Verify email now'}
          </button>
        )}

        {/* Password Reset flow */}
        {activeAction === 'reset' && !resolvedEmail && (
          <button
            type="button"
            onClick={() => void handleVerifyResetCode()}
            disabled={loading || !rawInput.trim()}
            className="w-full h-[42px] rounded-lg bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? 'Validating reset code…' : 'Continue to set new password'}
          </button>
        )}

        {activeAction === 'reset' && resolvedEmail && (
          <form onSubmit={handleConfirmPasswordReset} className="space-y-3 pt-2">
            <div className="p-2.5 rounded-lg bg-[#f9eaef] dark:bg-[#3b2530] text-xs text-[#8c3554] dark:text-[#f3b6cb]">
              Setting new password for: <strong>{resolvedEmail}</strong>
            </div>

            <div>
              <label
                htmlFor="modal-new-pw"
                className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="modal-new-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full h-[40px] pl-3 pr-9 rounded-lg border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-xs text-[#201a1d] dark:text-[#f5eaf0] placeholder:text-[#b4a6ac] focus:outline-none focus:border-[#d18aa3]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#9c8991] hover:text-[#201a1d] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-confirm-pw"
                className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1"
              >
                Confirm New Password
              </label>
              <input
                id="modal-confirm-pw"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full h-[40px] px-3 rounded-lg border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-xs text-[#201a1d] dark:text-[#f5eaf0] placeholder:text-[#b4a6ac] focus:outline-none focus:border-[#d18aa3]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-[42px] rounded-lg bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Saving new password…' : 'Save new password'}
            </button>
          </form>
        )}

        {/* Status display */}
        {statusMessage && (
          <div
            role="alert"
            className={`p-3 rounded-lg text-xs leading-relaxed ${
              statusMessage.type === 'success'
                ? 'bg-[#eef6f5] dark:bg-[#223232] text-[#2d5b5a] dark:text-[#bce0df]'
                : 'bg-[#f9eaef] dark:bg-[#3b2530] text-[#a1355b] dark:text-[#f3b6cb]'
            }`}
          >
            <div className="flex items-start gap-2">
              {statusMessage.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <p>{statusMessage.text}</p>
                {statusMessage.code && (
                  <p className="font-mono text-[10px] opacity-80">
                    Firebase code: [{statusMessage.code}]
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[#eadde1] dark:border-[#42353e] flex items-center justify-between text-[11px] text-[#8c7c83]">
          <span>Project: celtic-potential-l6t0w</span>
          <button
            type="button"
            onClick={onClose}
            className="hover:text-[#201a1d] dark:hover:text-white cursor-pointer font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
