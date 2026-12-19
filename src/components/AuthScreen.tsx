import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { Eye, EyeOff, KeyRound, Link2, MailCheck, RefreshCw } from 'lucide-react';
import { auth } from '../firebase';
import { AppLogo } from './AppLogo';
import { AuthActionModal } from './AuthActionModal';
import { DeleteAccountModal } from './DeleteAccountModal';

interface AuthScreenProps {
  onContinueLocal: () => void;
  onOpenPrivacy: () => void;
}

type AuthMode = 'signin' | 'signup' | 'reset';

export function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg = err instanceof Error ? err.message : '';

  if (code === 'auth/user-not-found') {
    return 'No account was found with this email. Tap "Create account" to sign up.';
  }
  if (code === 'auth/wrong-password') {
    return 'Incorrect password. If you forgot your password, tap "Forgot password?" to reset it.';
  }
  if (code === 'auth/invalid-credential') {
    return 'Email or password did not match an account. Double-check your email and password, tap "Create account" if you are new, or tap "Forgot password?" to reset your password.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address (e.g. name@example.com).';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in or resetting your password.';
  }
  if (code === 'auth/weak-password') {
    return 'Please choose a password with at least 6 characters.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'This email is already linked to another sign-in method. Sign in with that method instead.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/password sign-in is not enabled in Firebase Console for project celtic-potential-l6t0w.';
  }
  if (code === 'auth/invalid-action-code') {
    return 'The verification or reset link is invalid or has already been used. Please request a fresh link.';
  }
  if (code === 'auth/expired-action-code') {
    return 'This link or verification code has expired. Please request a fresh link.';
  }
  if (code === 'auth/user-disabled') {
    return 'This user account has been disabled. Please contact support.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Access is temporarily suspended. Please wait a few minutes or reset your password.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network connection unavailable. Check your connection or continue on this device.';
  }
  return msg ? `Authentication error: ${msg}` : 'Could not complete authentication right now. Please try again.';
}

export function AuthScreen({ onContinueLocal, onOpenPrivacy }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [actionModalOpen, setActionModalOpen] = useState(false);
  const [debugErrorDetails, setDebugErrorDetails] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setDebugErrorDetails(null);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setDebugErrorDetails(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMsg('Enter your email address.');
      return;
    }

    if (mode === 'reset') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg(
          `Password reset link sent to ${cleanEmail}. Check your inbox, spam, or copy the link to reset in-app.`
        );
      } catch (err) {
        const errCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as {code?: unknown}).code) : 'unknown';
        const errMsg = err instanceof Error ? err.message : String(err);
        setErrorMsg(mapAuthError(err));
        setDebugErrorDetails(`${errCode}: ${errMsg}`);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );
        const cleanName = displayName.trim();
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        await sendEmailVerification(cred.user);
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as {code?: unknown}).code) : 'unknown';
      const errMsg = err instanceof Error ? err.message : String(err);
      setErrorMsg(mapAuthError(err));
      setDebugErrorDetails(`${errCode}: ${errMsg}`);
    } finally {
      setLoading(false);
    }
  };

  const busy = loading;

  return (
    <section className="min-h-screen bg-[#f8edf0] dark:bg-[#181519] text-[#201a1d] dark:text-[#f5eaf0] flex">
      <div className="min-h-screen w-full max-w-[1600px] mx-auto bg-[#fffaf9] dark:bg-[#211d21] shadow-[0_0_80px_rgba(81,43,57,0.06)] grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
        {/* Left Editorial Artwork Column */}
        <div
          aria-hidden="true"
          className="hidden lg:flex flex-col relative overflow-hidden bg-[#fbf3f4] dark:bg-[#272127] border-r border-[#eadde1] dark:border-[#42353e] px-[6%] pt-8 pb-10"
        >
          <div className="flex items-center gap-2.5 text-[19px] font-extrabold tracking-[-0.8px] ml-1">
            <AppLogo size={34} />
            <span>
              memo<span className="font-normal text-[#9d858e]">studio</span>
            </span>
          </div>

          <div className="mt-auto relative z-10">
            <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase mb-4">
              A LITTLE SPACE FOR BIG THOUGHTS
            </div>
            <h2 className="text-[clamp(40px,4.6vw,64px)] font-extrabold leading-[0.98] tracking-[-3.4px]">
              Your mind,
              <br />
              <em className="font-serif-editorial italic font-normal text-[#cb7793] tracking-[-2px]">
                made tangible.
              </em>
            </h2>
            <p className="text-[#9b8990] text-[13px] mt-4">
              Catch the thought. Keep the good stuff.
            </p>
          </div>

          {/* Tilted Pastel Preview Cards */}
          <div className="relative h-[300px] mt-12 mb-2">
            <div className="absolute left-[2%] top-[40px] w-[min(250px,48%)] min-h-[170px] -rotate-6 rounded-[10px] bg-[#f3c0d5] p-[18px] shadow-[0_18px_40px_rgba(77,40,48,0.1)] border border-black/[0.04]">
              <div className="font-mono text-[10px] font-medium tracking-[0.7px] text-[#805b6a]">
                MEMO 001
              </div>
              <h3 className="text-[18px] font-bold leading-[1.15] tracking-[-0.5px] mt-5 mb-2 text-[#382932]">
                The art of noticing
              </h3>
              <p className="text-[11px] leading-[1.5] text-[#644e57]">
                The light on the kitchen wall. A sentence overheard on the bus.
              </p>
            </div>

            <div className="absolute left-[30%] top-0 z-10 w-[min(250px,48%)] min-h-[170px] rotate-3 rounded-[10px] bg-[#d9d8ef] p-[18px] shadow-[0_18px_40px_rgba(77,40,48,0.1)] border border-black/[0.04]">
              <div className="font-mono text-[10px] font-medium tracking-[0.7px] text-[#5b566d]">
                MEMO 002
              </div>
              <h3 className="text-[18px] font-bold leading-[1.15] tracking-[-0.5px] mt-5 mb-2 text-[#2f2c3f]">
                A brand that feels like Sunday
              </h3>
              <p className="text-[11px] leading-[1.5] text-[#5b566d]">
                Warm, thoughtful, unhurried.
              </p>
            </div>

            <div className="absolute left-[54%] top-[70px] w-[min(250px,48%)] min-h-[170px] -rotate-2 rounded-[10px] bg-[#a9c9c8] p-[18px] shadow-[0_18px_40px_rgba(77,40,48,0.1)] border border-black/[0.04]">
              <div className="font-mono text-[10px] font-medium tracking-[0.7px] text-[#4a5f5f]">
                MEMO 003
              </div>
              <h3 className="text-[18px] font-bold leading-[1.15] tracking-[-0.5px] mt-5 mb-2 text-[#233333]">
                Things to make real
              </h3>
              <p className="text-[11px] leading-[1.5] text-[#4a5f5f]">
                Build the small version first.
              </p>
            </div>
          </div>

          {/* Circular Est. 2026 Stamp */}
          <div className="absolute right-[9%] top-[14%] w-[92px] h-[92px] border border-[#e8cfd8] dark:border-[#51424d] rounded-full flex flex-col items-center justify-center text-[#b78396] rotate-[9deg]">
            <span className="font-mono text-[8px] tracking-[2px]">EST.</span>
            <strong className="font-serif-editorial text-[22px] leading-[0.9] text-center mt-1 font-normal">
              20
              <br />
              26
            </strong>
            <i className="not-italic absolute -right-3 top-0 text-xl text-[#d88aa5]">
              ✳
            </i>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="flex flex-col items-center justify-between lg:justify-center px-6 py-7 sm:px-[7%]">
          <div className="lg:hidden self-start flex items-center gap-2.5 text-[18px] font-extrabold tracking-[-0.8px] mb-10">
            <AppLogo size={32} />
            <span>
              memo<span className="font-normal text-[#9d858e]">studio</span>
            </span>
          </div>

          <div className="w-full max-w-[420px]">
            <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase">
              {mode === 'signup'
                ? 'CREATE YOUR ARCHIVE'
                : mode === 'reset'
                ? 'ACCOUNT RECOVERY'
                : 'WELCOME BACK'}
            </div>
            <h1 className="text-[clamp(34px,3.4vw,44px)] font-extrabold leading-[1] tracking-[-2.2px] mt-3">
              {mode === 'signup' ? (
                <>
                  Start your
                  <br />
                  <em className="font-serif-editorial italic font-normal text-[#cb7793] tracking-[-1.8px]">
                    studio.
                  </em>
                </>
              ) : mode === 'reset' ? (
                <>
                  Reset your
                  <br />
                  <em className="font-serif-editorial italic font-normal text-[#cb7793] tracking-[-1.8px]">
                    password.
                  </em>
                </>
              ) : (
                <>
                  Sign in to your
                  <br />
                  <em className="font-serif-editorial italic font-normal text-[#cb7793] tracking-[-1.8px]">
                    studio.
                  </em>
                </>
              )}
            </h1>
            <p className="text-[#9b8990] text-[13px] mt-3 mb-6">
              {mode === 'reset'
                ? 'Enter your email and we will send a password reset link.'
                : 'Your memos sync automatically across every device you sign into.'}
            </p>

            {/* Sign in / Create account switcher */}
            {mode !== 'reset' && (
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 p-1 rounded-[9px] bg-[#f4eaed] dark:bg-[#2d252c] mb-5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => switchMode('signin')}
                  className={`py-2 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-[#3a2f39] text-[#201a1d] dark:text-[#f5eaf0] shadow-xs'
                      : 'text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-[#f5eaf0]'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  className={`py-2 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-[#3a2f39] text-[#201a1d] dark:text-[#f5eaf0] shadow-xs'
                      : 'text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-[#f5eaf0]'
                  }`}
                >
                  Create account
                </button>
              </div>
            )}

            {/* Email / Password / Reset Form */}
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1.5"
                  >
                    Name (optional)
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    maxLength={80}
                    className="w-full h-[44px] px-3.5 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[13px] text-[#201a1d] dark:text-[#f5eaf0] placeholder:text-[#b4a6ac] focus:outline-none focus:border-[#d18aa3]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase mb-1.5"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-[44px] px-3.5 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[13px] text-[#201a1d] dark:text-[#f5eaf0] placeholder:text-[#b4a6ac] focus:outline-none focus:border-[#d18aa3]"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block font-mono text-[10px] tracking-[1.4px] text-[#a28f97] uppercase"
                    >
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-[11px] font-medium text-[#b56380] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        mode === 'signup' ? 'new-password' : 'current-password'
                      }
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full h-[44px] pl-3.5 pr-10 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] bg-white dark:bg-[#302830] text-[13px] text-[#201a1d] dark:text-[#f5eaf0] placeholder:text-[#b4a6ac] focus:outline-none focus:border-[#d18aa3]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#9c8991] hover:text-[#201a1d] dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-[46px] px-4 rounded-[9px] bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-[13px] font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                {loading
                  ? mode === 'reset'
                    ? 'Sending reset link…'
                    : mode === 'signup'
                    ? 'Creating account…'
                    : 'Signing in…'
                  : mode === 'reset'
                  ? 'Send password reset link'
                  : mode === 'signup'
                  ? 'Create account with email'
                  : 'Sign in with email'}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="w-full py-2 text-xs font-medium text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-[#f5eaf0] cursor-pointer"
                >
                  ← Back to sign in
                </button>
              )}
            </form>

            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={onContinueLocal}
                disabled={busy}
                className="w-full h-[42px] px-4 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] text-[#6d5c64] dark:text-[#d1bcc5] text-xs font-semibold hover:bg-[#f4eaed]/60 dark:hover:bg-[#302830] transition-colors cursor-pointer"
              >
                Continue on this device ↗
              </button>
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="w-full py-1.5 text-center font-mono text-[10px] tracking-[1.2px] uppercase text-[#a28f97] hover:text-[#382b31] dark:hover:text-[#f6eaf0] transition-colors cursor-pointer"
              >
                Privacy Policy &amp; Data Safety ↗
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActionModalOpen(true)}
              className="mt-2.5 w-full py-2 px-3 rounded-[8px] bg-transparent hover:bg-[#f4eaed]/50 dark:hover:bg-[#302830] text-[11px] text-[#a18e96] hover:text-[#5b3d4a] dark:hover:text-[#f6eaf0] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Verify email or reset password with email link</span>
            </button>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-lg bg-[#f9eaef] dark:bg-[#3b2530] text-xs text-[#a1355b] dark:text-[#f3b6cb] leading-relaxed space-y-1.5"
              >
                <p><strong>{errorMsg}</strong></p>
                {debugErrorDetails && (
                  <div className="pt-1.5 border-t border-[#f0cdd9] dark:border-[#583747] flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#f3c0d5]/60 dark:bg-[#49333f] text-[#6d253f] dark:text-[#f2c4d6]">
                      Firebase: {debugErrorDetails.split(':')[0]}
                    </span>
                    <span className="font-mono text-[10px] opacity-90 break-all">{debugErrorDetails}</span>
                  </div>
                )}
              </div>
            )}

            {infoMsg && (
              <p
                role="status"
                aria-live="polite"
                className="mt-4 p-3 rounded-lg bg-[#eef6f5] dark:bg-[#223232] text-xs text-[#2d5b5a] dark:text-[#bce0df] leading-relaxed flex items-start gap-2"
              >
                <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </p>
            )}
          </div>

          <p className="mt-8 font-mono text-[9px] tracking-[1.5px] text-[#b5a4aa] uppercase">
            YOUR IDEAS ARE YOURS. ALWAYS.{' '}
            <span className="text-[#d88aa5] ml-2">✳</span>
          </p>
        </div>
      </div>

      <AuthActionModal
        isOpen={actionModalOpen}
        onClose={() => setActionModalOpen(false)}
        onSuccess={(msg) => {
          setInfoMsg(msg);
          setErrorMsg(null);
          setActionModalOpen(false);
        }}
      />
    </section>
  );
}

interface VerificationScreenProps {
  user: User;
  onVerified: () => void;
  onContinueLocal: () => void;
}

export function VerificationScreen({
  user,
  onVerified,
  onContinueLocal,
}: VerificationScreenProps) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [debugNoticeCode, setDebugNoticeCode] = useState<string | null>(null);
  const [actionModalOpen, setActionModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const handleCheckVerified = async () => {
    setChecking(true);
    setNotice(null);
    setDebugNoticeCode(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      if (auth.currentUser?.emailVerified) {
        onVerified();
      } else {
        setNotice(
          'Your email is not verified yet. Open the verification link in your inbox, paste the link below, or tap check again.'
        );
      }
    } catch (err) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as {code?: unknown}).code) : 'unknown';
      setNotice('Could not check verification status right now. Please try again.');
      setDebugNoticeCode(errCode);
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setNotice(null);
    setDebugNoticeCode(null);
    try {
      await sendEmailVerification(user);
      setNotice(`Verification link re-sent to ${user.email || 'your email'}. Check your inbox and spam folder.`);
    } catch (err) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as {code?: unknown}).code) : 'unknown';
      setNotice(mapAuthError(err));
      setDebugNoticeCode(errCode);
    } finally {
      setResending(false);
    }
  };

  return (
    <section className="min-h-screen bg-[#f8edf0] dark:bg-[#181519] text-[#201a1d] dark:text-[#f5eaf0] flex items-center justify-center p-5">
      <div className="w-full max-w-[460px] bg-[#fffaf9] dark:bg-[#211d21] border border-[#eadde1] dark:border-[#42353e] rounded-2xl p-7 shadow-[0_18px_50px_rgba(77,40,48,0.1)] space-y-5">
        <div className="flex items-center gap-2.5 text-[18px] font-extrabold tracking-[-0.8px]">
          <AppLogo size={32} />
          <span>
            memo<span className="font-normal text-[#9d858e]">studio</span>
          </span>
        </div>

        <div className="w-11 h-11 rounded-xl bg-[#f1dce3] dark:bg-[#49333f] text-[#a84f70] dark:text-[#f2c4d6] flex items-center justify-center">
          <MailCheck className="w-5 h-5" />
        </div>

        <div>
          <div className="font-mono text-[10px] tracking-[1.5px] text-[#a28f97] uppercase">
            VERIFY TO ENABLE CLOUD SYNC
          </div>
          <h1 className="text-2xl font-bold tracking-tight mt-1.5">
            Check your inbox
          </h1>
          <p className="text-xs text-[#8c7c83] leading-relaxed mt-2">
            We sent a verification link to{' '}
            <strong className="text-[#201a1d] dark:text-[#f5eaf0]">
              {user.email || 'your email address'}
            </strong>
            . Confirming your email keeps your cross-device cloud archive secure.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleCheckVerified}
            disabled={checking}
            className="w-full h-[46px] px-4 rounded-[9px] bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>
              {checking ? 'Checking status…' : "I've verified — continue"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="w-full h-[42px] px-4 rounded-[9px] border border-[#eadde1] dark:border-[#51424d] text-xs font-semibold text-[#6d5c64] dark:text-[#d1bcc5] hover:bg-[#f4eaed]/60 dark:hover:bg-[#302830] cursor-pointer disabled:opacity-60"
          >
            {resending ? 'Sending…' : 'Resend verification email'}
          </button>

          <button
            type="button"
            onClick={() => setActionModalOpen(true)}
            className="w-full py-2 px-3 rounded-[8px] bg-transparent hover:bg-[#f4eaed]/50 dark:hover:bg-[#302830] text-[11px] text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-[#f6eaf0] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Paste email verification link or code</span>
          </button>

          <div className="flex items-center justify-between pt-2 text-xs">
            <button
              type="button"
              onClick={onContinueLocal}
              className="text-[#8c7c83] hover:text-[#201a1d] dark:hover:text-white cursor-pointer"
            >
              Use local device mode
            </button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                className="text-[#8c7c83] hover:text-[#b5476d] hover:underline cursor-pointer"
              >
                Delete account
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="text-[#b5476d] font-medium hover:underline cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="p-3 rounded-lg bg-[#f4eaed] dark:bg-[#302830] text-xs text-[#65545b] dark:text-[#d8c4ce] leading-relaxed space-y-1"
          >
            <p>{notice}</p>
            {debugNoticeCode && (
              <p className="font-mono text-[9px] opacity-75">
                Firebase code: [{debugNoticeCode}]
              </p>
            )}
          </div>
        )}
      </div>

      <AuthActionModal
        isOpen={actionModalOpen}
        onClose={() => setActionModalOpen(false)}
        initialMode="verifyEmail"
        onSuccess={() => {
          setActionModalOpen(false);
          onVerified();
        }}
      />

      <DeleteAccountModal
        isOpen={deleteModalOpen}
        user={user}
        onClose={() => setDeleteModalOpen(false)}
        onDeleted={() => setDeleteModalOpen(false)}
      />
    </section>
  );
}
