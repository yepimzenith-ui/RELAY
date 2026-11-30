import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  MailCheck,
  Shield,
  Server,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { api, getApiOrigin, setCustomApiOrigin, setMemoryToken } from '../lib/api';
import { RelayLogo } from './RelayLogo';
import type { AuthUser } from '../types';

type AuthMode = 'login' | 'signup' | 'verify' | 'recover' | 'reset-password' | 'claim-owner';
type RecoverTab = 'email' | 'code' | 'lost-email';

function evaluatePassword(pw: string) {
  const checks = {
    length: pw.length >= 8,
    caseMix: /[a-z]/.test(pw) && /[A-Z]/.test(pw),
    number: /\d/.test(pw),
    symbol: /[^A-Za-z0-9]/.test(pw),
  };
  let score = 0;
  if (checks.length) score += 1;
  if (checks.caseMix) score += 1;
  if (checks.number) score += 1;
  if (checks.symbol) score += 1;
  if (pw.length >= 12) score += 1;

  if (!pw) return { score: 0, label: '', color: 'bg-white/10', textColor: 'text-slate-400', checks };
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-red-500', textColor: 'text-red-400', checks };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500', textColor: 'text-amber-400', checks };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-sky-500', textColor: 'text-sky-400', checks };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500', textColor: 'text-emerald-400', checks };
}

export function LandingAuth({
  initialBanner,
  onAuthenticated,
}: {
  initialBanner?: { type: 'ok' | 'err'; text: string } | null;
  onAuthenticated: (
    user: AuthUser,
    token: string,
    extra?: { recoveryCode?: string; requiresVerification?: boolean }
  ) => void;
}) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [recoverTab, setRecoverTab] = useState<RecoverTab>('email');
  const [hasOwner, setHasOwner] = useState<boolean | null>(null);
  const [allowReg, setAllowReg] = useState(true);
  const [requiresOwnerPasscode, setRequiresOwnerPasscode] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [backendError, setBackendError] = useState<string | null>(null);
  const [showServerConnect, setShowServerConnect] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiOrigin());

  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptedLegal, setAcceptedLegal] = useState(true);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [ownerPasscode, setOwnerPasscode] = useState('');

  // Login MFA challenge
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');

  // URL reset password & lost-email recovery state
  const [resetToken, setResetToken] = useState('');
  const [contactNote, setContactNote] = useState('');
  const [recoveryDetails, setRecoveryDetails] = useState('');

  // Pending post-signup verification state
  const [pendingSession, setPendingSession] = useState<{
    user: AuthUser;
    token: string;
    recoveryCode?: string;
    deliveredExternally?: boolean;
    deliveryError?: string;
    emailProviderConfigured?: boolean;
  } | null>(null);
  const [verifyInput, setVerifyInput] = useState('');
  const [showChangeEmail, setShowChangeEmail] = useState(false);
  const [changeEmailInput, setChangeEmailInput] = useState('');
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialBanner?.type === 'err' ? initialBanner.text : null);
  const [notice, setNotice] = useState<string | null>(initialBanner?.type === 'ok' ? initialBanner.text : null);

  const loadBootstrapStatus = async (preserveMode = false) => {
    setBackendStatus('checking');
    setBackendError(null);
    const pathname = window.location.pathname;
    try {
      const res = await api<{
        hasOwner: boolean;
        allowRegistration: boolean;
        requiresOwnerPasscode: boolean;
      }>('/auth/bootstrap-status');
      setBackendStatus('online');
      setBackendError(null);
      setHasOwner(res.hasOwner);
      setAllowReg(res.allowRegistration);
      setRequiresOwnerPasscode(res.requiresOwnerPasscode);
      if (!preserveMode && !res.hasOwner && pathname !== '/reset-password') {
        setMode('claim-owner');
      } else if (res.hasOwner && mode === 'claim-owner') {
        setMode('login');
      }
    } catch (err: any) {
      setBackendStatus('offline');
      setBackendError(
        err?.message || 'Unable to reach the Relay backend server. Ensure the Node server is running.'
      );
      setHasOwner(null);
    }
  };

  useEffect(() => {
    const pathname = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');

    if (pathname === '/verify-email' && urlToken) {
      window.history.replaceState({}, '', '/');
      setLoading(true);
      api<{ ok: boolean; user: AuthUser }>('/auth/verify-email-link', {
        method: 'POST',
        body: JSON.stringify({ token: urlToken }),
      })
        .then((res) => {
          setNotice(`Email verified for @${res.user.username}. You can now sign in.`);
          setMode('login');
        })
        .catch((err: any) => {
          setError(err.message || 'Verification link is invalid or expired.');
        })
        .finally(() => setLoading(false));
    } else if (pathname === '/reset-password' && urlToken) {
      window.history.replaceState({}, '', '/');
      setResetToken(urlToken);
      setMode('reset-password');
    }

    loadBootstrapStatus(false);
  }, []);

  const pwStrength = useMemo(() => evaluatePassword(password), [password]);

  const usernameValid = username.trim() === '' || /^[a-zA-Z0-9_.-]{3,24}$/.test(username.trim());
  const emailValid = email.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setShowPassword(false);
    setMfaRequired(false);
    setMfaCode('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'signup' || mode === 'claim-owner') {
      if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username.trim())) {
        setError('Username must be 3–24 characters using letters, numbers, underscores, dots, or hyphens.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Please enter a valid email address (for example, name@domain.com).');
        return;
      }
      if (password.length < 8) {
        setError('Please choose a password with at least 8 characters.');
        return;
      }
      if (mode === 'signup' && !acceptedLegal) {
        setError('Please agree to the Terms of Service and Privacy Policy to create your account.');
        return;
      }
    }

    if (mode === 'reset-password' && password.length < 8) {
      setError('Please choose a new password with at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api<{
          token?: string;
          user?: AuthUser;
          mfaRequired?: boolean;
          requireEmailVerification?: boolean;
        }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            identifier,
            password,
            rememberMe,
            mfaCode: mfaRequired ? mfaCode.trim() : undefined,
          }),
        });
        if (res.mfaRequired || !res.token || !res.user) {
          setMfaRequired(true);
          return;
        }
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.token, {
          requiresVerification: Boolean(res.requireEmailVerification),
        });
      } else if (mode === 'signup') {
        const res = await api<{
          token: string;
          user: AuthUser;
          recoveryCode: string;
          requiresVerification?: boolean;
          requireEmailVerification?: boolean;
          deliveredExternally?: boolean;
          deliveryError?: string;
          emailProviderConfigured?: boolean;
        }>('/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            username,
            email,
            password,
            displayName,
            locale: navigator.language || 'en-US',
          }),
        });
        setMemoryToken(res.token);
        if (res.requiresVerification) {
          setPendingSession({
            user: res.user,
            token: res.token,
            recoveryCode: res.recoveryCode,
            deliveredExternally: res.deliveredExternally,
            deliveryError: res.deliveryError,
            emailProviderConfigured: res.emailProviderConfigured,
          });
          setVerifyInput('');
          setChangeEmailInput(res.user.email);
          setMode('verify');
        } else {
          onAuthenticated(res.user, res.token, {
            recoveryCode: res.recoveryCode,
            requiresVerification: false,
          });
        }
      } else if (mode === 'claim-owner') {
        const res = await api<{ token: string; user: AuthUser; recoveryCode: string }>('/auth/claim-owner', {
          method: 'POST',
          body: JSON.stringify({
            username,
            email,
            password,
            displayName,
            locale: navigator.language || 'en-US',
            ownerPasscode: requiresOwnerPasscode ? ownerPasscode : undefined,
          }),
        });
        setMemoryToken(res.token);
        onAuthenticated(res.user, res.token, {
          recoveryCode: res.recoveryCode,
          requiresVerification: false,
        });
      } else if (mode === 'reset-password') {
        await api('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        setNotice('Password updated and previous sessions cleared. Sign in with your new password.');
        setResetToken('');
        setPassword('');
        setMode('login');
      } else if (mode === 'recover') {
        if (recoverTab === 'email') {
          const res = await api<{ ok: boolean; message: string }>('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ emailOrUsername: identifier }),
          });
          setNotice(res.message);
        } else if (recoverTab === 'code') {
          const res = await api<{ ok: boolean; newRecoveryCode: string }>('/auth/recover', {
            method: 'POST',
            body: JSON.stringify({
              identifier,
              recoveryCode,
              newPassword: password,
            }),
          });
          setNotice(`Password updated. Save your new one-time recovery code: ${res.newRecoveryCode}`);
          setMode('login');
          setPassword('');
        } else {
          const res = await api<{ ok: boolean; message: string }>('/auth/recovery-request', {
            method: 'POST',
            body: JSON.stringify({
              identifier,
              contactNote,
              details: recoveryDetails,
            }),
          });
          setNotice(res.message);
          setContactNote('');
          setRecoveryDetails('');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Could not complete your request. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSession) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await api<{ ok: boolean; user: AuthUser }>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyInput.trim() }),
      });
      onAuthenticated(res.user, pendingSession.token, {
        recoveryCode: pendingSession.recoveryCode,
      });
    } catch (err: any) {
      setError(err.message || 'Verification code did not match. Please double-check and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingSession) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await api<{
        ok: boolean;
        deliveredExternally?: boolean;
        deliveryError?: string;
        emailProviderConfigured?: boolean;
      }>('/auth/resend-verification', { method: 'POST' });
      setPendingSession((prev) =>
        prev
          ? {
              ...prev,
              deliveredExternally: res.deliveredExternally,
              deliveryError: res.deliveryError,
              emailProviderConfigured: res.emailProviderConfigured,
            }
          : prev
      );
      if (res.deliveredExternally) {
        setNotice(`A new verification email has been sent to ${pendingSession.user.email}.`);
      } else if (res.deliveryError) {
        setError(`Email delivery failed: ${res.deliveryError}`);
      } else {
        setError('External email delivery is not configured yet on this server. Configure SMTP or Resend secrets to receive codes by email.');
      }
    } catch (err: any) {
      setError(err.message || 'Could not resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePendingEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSession) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await api<{
        ok: boolean;
        user: AuthUser;
        deliveredExternally?: boolean;
        deliveryError?: string;
        emailProviderConfigured?: boolean;
      }>('/auth/change-email', {
        method: 'POST',
        body: JSON.stringify({ newEmail: changeEmailInput.trim() }),
      });
      setPendingSession((prev) =>
        prev
          ? {
              ...prev,
              user: res.user,
              deliveredExternally: res.deliveredExternally,
              deliveryError: res.deliveryError,
              emailProviderConfigured: res.emailProviderConfigured,
            }
          : prev
      );
      setVerifyInput('');
      setShowChangeEmail(false);
      if (res.deliveredExternally) {
        setNotice(`Email updated to ${res.user.email}. Check your inbox for the verification link or code.`);
      } else if (res.deliveryError) {
        setError(`Email updated to ${res.user.email}, but delivery failed: ${res.deliveryError}`);
      } else {
        setNotice(`Email updated to ${res.user.email}.`);
      }
    } catch (err: any) {
      setError(err.message || 'Could not update email address.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelPendingSignup = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {}
    setMemoryToken(null);
    setPendingSession(null);
    switchMode('login');
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#090B10] text-slate-100 flex flex-col">
      {/* Subtle Atmospheric Background Gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-40 -left-32 h-[480px] w-[480px] rounded-full bg-blue-600/12 blur-[120px]" />
        <div className="absolute top-1/3 -right-32 h-[420px] w-[420px] rounded-full bg-sky-500/10 blur-[120px]" />
        <div className="absolute bottom-0 left-1/3 h-[340px] w-[540px] rounded-full bg-indigo-600/8 blur-[120px]" />
      </div>

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090B10]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a href="#top" className="shrink-0">
            <RelayLogo size={30} showWordmark />
          </a>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a href="#capabilities" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#relay-boost" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Relay Boost
            </a>
            <a href="#governance" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Safety & Roles
            </a>
            <a href="#architecture" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Open Stack
            </a>
          </nav>
          <div className="flex items-center gap-3 shrink-0">
            {mode !== 'login' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="hidden sm:inline-flex text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                Sign In
              </button>
            )}
            <a
              href="#auth-panel"
              onClick={() => switchMode(hasOwner === false ? 'claim-owner' : 'signup')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              {hasOwner === false ? 'Setup Relay' : 'Get Started'}
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Hero Split */}
      <main id="top" className="relative z-10 flex-1">
        <section className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-10 px-6 py-10 lg:grid-cols-12 lg:py-14">
          {/* Left Hero Story + Visual Anchor */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="flex flex-col justify-between gap-8 lg:col-span-6"
          >
            <div>
              <p className="text-xs font-medium tracking-wide text-blue-400">
                Global Communication · Real-Time Voice & Messaging
              </p>
              <h1
                className="mt-3 font-display font-bold tracking-tight text-white"
                style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.35rem)', lineHeight: 1.09, textWrap: 'balance' as any }}
              >
                Your people. Your spaces. Your conversations. Welcome to Relay.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
                Relay brings friends, families, and global communities together in one modern, calm workspace — with
                real-time chat, crystal-clear voice rooms, and free Relay Boost personalisation for everyone.
              </p>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#10131C] aspect-[16/9] shadow-xl">
              <img
                src={`${((import.meta as any).env?.BASE_URL || '/').replace(/\/$/, '')}/src/assets/images/relay_hero_banner_1795682018504.jpg`}
                alt="Relay modern architectural communication workspace"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090B10] via-[#090B10]/25 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                <span>Direct Messages · Communities · Live Voice Rooms</span>
                <span className="font-mono text-slate-400">Always Free · No Paywalls</span>
              </div>
            </div>
          </motion.div>

          {/* Right Auth Card */}
          <motion.div
            id="auth-panel"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.06 }}
            className="lg:col-span-6 flex flex-col justify-center"
          >
            <div className="rounded-2xl border border-white/10 bg-[#10131C]/95 backdrop-blur-sm p-6 sm:p-8 shadow-2xl">
              {backendStatus === 'offline' && (
                <div className="mb-5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs space-y-2.5">
                  <div className="flex items-start gap-2.5 text-amber-200">
                    <Server className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-300">Relay Backend Server Not Connected</div>
                      <p className="text-slate-300 leading-relaxed">
                        {backendError ||
                          'Sign in, account creation, and claiming ownership require the Relay Node/SQLite server (`npm run build && npm start`). Static hosts like GitHub Pages cannot run the backend directly unless connected to a hosted Relay server URL.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => loadBootstrapStatus(false)}
                      className="rounded-md bg-amber-500/20 border border-amber-500/30 px-2.5 py-1 font-medium text-amber-200 hover:bg-amber-500/30 transition-colors"
                    >
                      Retry Connection
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowServerConnect((v) => !v)}
                      className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 font-medium text-slate-200 hover:bg-white/10 transition-colors"
                    >
                      {showServerConnect ? 'Hide Server URL' : 'Connect Backend URL'}
                    </button>
                  </div>
                  {showServerConnect && (
                    <div className="pl-6 pt-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={serverUrlInput}
                          onChange={(e) => setServerUrlInput(e.target.value)}
                          placeholder="https://your-relay-server.onrender.com"
                          className="flex-1 rounded-lg border border-white/15 bg-[#090B10] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const saved = setCustomApiOrigin(serverUrlInput);
                            if (!saved && serverUrlInput.trim()) {
                              setError('Enter a valid http:// or https:// backend server URL.');
                              return;
                            }
                            if (saved) setServerUrlInput(saved);
                            setError(null);
                            loadBootstrapStatus(false);
                          }}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                        >
                          Connect
                        </button>
                      </div>
                      {getApiOrigin() && (
                        <button
                          type="button"
                          onClick={() => {
                            setServerUrlInput('');
                            setCustomApiOrigin(null);
                            loadBootstrapStatus(false);
                          }}
                          className="text-[11px] text-slate-400 hover:text-white underline"
                        >
                          Reset to default same-origin (/api)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {mode !== 'verify' && mode !== 'reset-password' && (
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#090B10] p-1 border border-white/5 mb-6">
                  {hasOwner === false && (
                    <button
                      type="button"
                      onClick={() => switchMode('claim-owner')}
                      className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        mode === 'claim-owner'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Claim Owner
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  {allowReg && (
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        mode === 'signup' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Create Account
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => switchMode('recover')}
                    className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === 'recover' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Recover
                  </button>
                </div>
              )}

              <AnimatePresence mode="wait">
                {mode === 'verify' && pendingSession ? (
                  <motion.div
                    key="verify"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-400">
                        <MailCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-display text-xl font-bold text-white">Verify your email to enter Relay</h2>
                        <p className="text-xs text-slate-400">
                          We require email verification for <span className="text-slate-200">{pendingSession.user.email}</span>.
                        </p>
                      </div>
                    </div>

                    {error && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}

                    {notice && (
                      <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{notice}</span>
                      </div>
                    )}

                    {pendingSession.deliveredExternally ? (
                      <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3.5 text-xs text-slate-200 space-y-1">
                        <div className="font-medium text-blue-300">Check your email inbox</div>
                        <p className="text-slate-300">
                          We sent a verification link and code to <span className="text-white">{pendingSession.user.email}</span>. Enter the code below or click the link in that email.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-slate-200 space-y-1.5">
                        <div className="font-medium text-amber-300">
                          {pendingSession.deliveryError
                            ? 'Email Delivery Failed'
                            : 'Email Provider Not Configured'}
                        </div>
                        <p className="text-slate-300 leading-relaxed">
                          {pendingSession.deliveryError
                            ? `We could not deliver the verification email (${pendingSession.deliveryError}). For security, verification codes are only sent to your inbox and are never displayed on screen.`
                            : 'External email delivery (SMTP or Resend) is not configured on this server yet. For security, verification codes are never displayed on screen — ask the Platform Owner to configure SMTP or Resend secrets and click Resend Code.'}
                        </p>
                      </div>
                    )}

                    {pendingSession.recoveryCode && (
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-emerald-300">Save Your Recovery Code</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(pendingSession.recoveryCode || '');
                              setCopiedRecovery(true);
                              setTimeout(() => setCopiedRecovery(false), 1600);
                            }}
                            className="inline-flex items-center gap-1 text-emerald-200 hover:text-white"
                          >
                            <Copy className="w-3 h-3" /> {copiedRecovery ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <div className="font-mono text-sm font-semibold text-white select-all">
                          {pendingSession.recoveryCode}
                        </div>
                        <p className="text-[11px] text-emerald-200/80">
                          Keep this code somewhere safe in case you ever lose access to your email or password.
                        </p>
                      </div>
                    )}

                    <form onSubmit={handleCompleteVerification} className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Verification Code</label>
                        <input
                          type="text"
                          required
                          value={verifyInput}
                          onChange={(e) => setVerifyInput(e.target.value)}
                          placeholder="Enter verification code"
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <button
                          type="submit"
                          disabled={loading}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {loading ? 'Verifying...' : 'Verify Email & Enter Relay'}
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleResendVerification}
                          className="rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
                        >
                          Resend Code
                        </button>
                      </div>
                    </form>

                    <div className="border-t border-white/10 pt-3 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                        <button
                          type="button"
                          onClick={() => setShowChangeEmail((v) => !v)}
                          className="text-blue-400 hover:text-blue-300 hover:underline"
                        >
                          {showChangeEmail ? 'Cancel email change' : 'Wrong email? Change email address'}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelPendingSignup}
                          className="text-slate-400 hover:text-white"
                        >
                          Sign out / Different account
                        </button>
                      </div>

                      {showChangeEmail && (
                        <form onSubmit={handleChangePendingEmail} className="flex items-center gap-2">
                          <input
                            type="email"
                            required
                            value={changeEmailInput}
                            onChange={(e) => setChangeEmailInput(e.target.value)}
                            placeholder="Enter corrected email"
                            className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={loading}
                            className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
                          >
                            Update
                          </button>
                        </form>
                      )}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={`${mode}-${recoverTab}-${mfaRequired ? 'mfa' : 'std'}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-3 mb-2">
                      <RelayLogo size={28} />
                      <h2 className="font-display text-xl font-bold text-white">
                        {mode === 'claim-owner' && 'Initialise Platform Owner'}
                        {mode === 'login' && (mfaRequired ? 'Two-Factor Verification' : 'Welcome back.')}
                        {mode === 'signup' && 'Join Relay'}
                        {mode === 'recover' && 'Account Recovery'}
                        {mode === 'reset-password' && 'Choose a New Password'}
                      </h2>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-400">
                      {mode === 'claim-owner' &&
                        'No Platform Owner exists yet. Create the primary owner account to manage staff roles, safety controls, and community spaces.'}
                      {mode === 'login' &&
                        (mfaRequired
                          ? 'Enter the 6-digit code from your authenticator app or a single-use backup code.'
                          : 'Welcome back. Your conversations are waiting.')}
                      {mode === 'signup' &&
                        'Create your free global account to connect with friends, join communities, and unlock Relay Boost personalisation.'}
                      {mode === 'recover' &&
                        'Recover your account using an email reset link, your RLY recovery code, or an owner-reviewed lost-email request.'}
                      {mode === 'reset-password' &&
                        'Enter your new password below. All previous device sessions will be signed out once updated.'}
                    </p>

                    {error && (
                      <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}

                    {notice && (
                      <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="select-all">{notice}</span>
                      </div>
                    )}

                    {mode === 'recover' && (
                      <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#090B10] p-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => { setRecoverTab('email'); setError(null); setNotice(null); }}
                          className={`rounded-md py-1.5 font-medium transition-colors ${
                            recoverTab === 'email' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Email Link
                        </button>
                        <button
                          type="button"
                          onClick={() => { setRecoverTab('code'); setError(null); setNotice(null); }}
                          className={`rounded-md py-1.5 font-medium transition-colors ${
                            recoverTab === 'code' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          RLY Code
                        </button>
                        <button
                          type="button"
                          onClick={() => { setRecoverTab('lost-email'); setError(null); setNotice(null); }}
                          className={`rounded-md py-1.5 font-medium transition-colors ${
                            recoverTab === 'lost-email' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Lost Email
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                      {mode === 'login' && mfaRequired && (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">
                              Authenticator or Backup Code
                            </label>
                            <input
                              type="text"
                              required
                              autoFocus
                              value={mfaCode}
                              onChange={(e) => setMfaCode(e.target.value)}
                              placeholder="123456 or RLY-MFA-XXXXXX"
                              className="w-full rounded-lg border border-blue-500/40 bg-[#090B10] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => { setMfaRequired(false); setMfaCode(''); setError(null); }}
                            className="text-xs text-slate-400 hover:text-white"
                          >
                            ← Use a different account
                          </button>
                        </div>
                      )}

                      {((mode === 'login' && !mfaRequired) || mode === 'recover') && (
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">
                            Email Address or Username
                          </label>
                          <input
                            type="text"
                            required
                            autoComplete="username"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            placeholder="name@example.com or @username"
                            className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none transition-colors"
                          />
                        </div>
                      )}

                      {(mode === 'signup' || mode === 'claim-owner') && (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                              <input
                                type="text"
                                required
                                autoComplete="username"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder="alex_rivera"
                                className={`w-full rounded-lg border bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition-colors ${
                                  usernameValid
                                    ? 'border-white/10 focus:border-blue-500'
                                    : 'border-red-500/50 focus:border-red-400'
                                }`}
                              />
                              {!usernameValid && (
                                <p className="mt-1 text-[11px] text-red-400">
                                  3–24 characters: letters, numbers, _, ., or -
                                </p>
                              )}
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                                Display Name <span className="text-slate-500">(optional)</span>
                              </label>
                              <input
                                type="text"
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                placeholder="Alex Rivera"
                                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none transition-colors"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                            <input
                              type="email"
                              required
                              autoComplete="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="alex@example.com"
                              className={`w-full rounded-lg border bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition-colors ${
                                emailValid
                                  ? 'border-white/10 focus:border-blue-500'
                                  : 'border-red-500/50 focus:border-red-400'
                              }`}
                            />
                            {!emailValid && (
                              <p className="mt-1 text-[11px] text-red-400">
                                Enter a valid international email address (e.g. name@domain.com).
                              </p>
                            )}
                          </div>
                        </>
                      )}

                      {mode === 'recover' && recoverTab === 'code' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Recovery Code</label>
                          <input
                            type="text"
                            required
                            value={recoveryCode}
                            onChange={(e) => setRecoveryCode(e.target.value)}
                            placeholder="RLY-XXXXXXXXXXXX"
                            className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      )}

                      {mode === 'recover' && recoverTab === 'lost-email' && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">How should the Owner contact you?</label>
                            <input
                              type="text"
                              required
                              value={contactNote}
                              onChange={(e) => setContactNote(e.target.value)}
                              placeholder="Alternate email or community handle"
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">Account ownership details</label>
                            <textarea
                              rows={2}
                              value={recoveryDetails}
                              onChange={(e) => setRecoveryDetails(e.target.value)}
                              placeholder="Communities you belong to or approximate signup date..."
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                        </>
                      )}

                      {mode === 'claim-owner' && requiresOwnerPasscode && (
                        <div>
                          <label className="block text-xs font-medium text-amber-300 mb-1.5">Owner Setup Passcode</label>
                          <input
                            type="password"
                            required
                            value={ownerPasscode}
                            onChange={(e) => setOwnerPasscode(e.target.value)}
                            placeholder="Configured server owner passcode"
                            className="w-full rounded-lg border border-amber-500/30 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                          />
                        </div>
                      )}

                      {((mode === 'login' && !mfaRequired) ||
                        mode === 'signup' ||
                        mode === 'claim-owner' ||
                        mode === 'reset-password' ||
                        (mode === 'recover' && recoverTab === 'code')) && (
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="block text-xs font-medium text-slate-300">
                              {mode === 'recover' || mode === 'reset-password' ? 'New Password' : 'Password'}
                            </label>
                            {mode === 'login' && (
                              <button
                                type="button"
                                onClick={() => switchMode('recover')}
                                className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                              minLength={mode === 'login' ? 1 : 8}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="••••••••"
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-3.5 pr-10 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-2.5 text-slate-400 hover:text-white transition-colors"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>

                          {/* Password Strength Indicator & Checklist */}
                          {mode !== 'login' && (
                            <div className="mt-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-3">
                                <div className="grid flex-1 grid-cols-4 gap-1.5">
                                  {[1, 2, 3, 4].map((level) => (
                                    <div
                                      key={level}
                                      className={`h-1.5 rounded-full transition-colors ${
                                        pwStrength.score >= level ? pwStrength.color : 'bg-white/10'
                                      }`}
                                    />
                                  ))}
                                </div>
                                {pwStrength.label && (
                                  <span className={`text-[11px] font-medium ${pwStrength.textColor}`}>
                                    {pwStrength.label}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                                <div
                                  className={`flex items-center gap-1.5 ${
                                    pwStrength.checks.length ? 'text-emerald-400' : 'text-slate-500'
                                  }`}
                                >
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>8+ characters</span>
                                </div>
                                <div
                                  className={`flex items-center gap-1.5 ${
                                    pwStrength.checks.caseMix ? 'text-emerald-400' : 'text-slate-500'
                                  }`}
                                >
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>Upper & lowercase</span>
                                </div>
                                <div
                                  className={`flex items-center gap-1.5 ${
                                    pwStrength.checks.number ? 'text-emerald-400' : 'text-slate-500'
                                  }`}
                                >
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>Includes a number</span>
                                </div>
                                <div
                                  className={`flex items-center gap-1.5 ${
                                    pwStrength.checks.symbol ? 'text-emerald-400' : 'text-slate-500'
                                  }`}
                                >
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>Special character</span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {mode === 'login' && !mfaRequired && (
                        <div className="flex items-center justify-between gap-3 pt-0.5">
                          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={rememberMe}
                              onChange={(e) => setRememberMe(e.target.checked)}
                              className="h-3.5 w-3.5 rounded accent-blue-500"
                            />
                            <span>Remember me on this device</span>
                          </label>
                          <span className="text-[11px] text-slate-500">2FA & Session controls inside</span>
                        </div>
                      )}

                      {mode === 'signup' && (
                        <label className="flex items-start gap-2.5 text-xs text-slate-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={acceptedLegal}
                            onChange={(e) => setAcceptedLegal(e.target.checked)}
                            className="mt-0.5 h-3.5 w-3.5 rounded accent-blue-500 shrink-0"
                          />
                          <span>
                            I agree to Relay&apos;s{' '}
                            <button
                              type="button"
                              onClick={() => setLegalModal('terms')}
                              className="text-blue-400 hover:underline"
                            >
                              Terms of Service
                            </button>{' '}
                            and{' '}
                            <button
                              type="button"
                              onClick={() => setLegalModal('privacy')}
                              className="text-blue-400 hover:underline"
                            >
                              Privacy Policy
                            </button>
                            .
                          </span>
                        </label>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
                      >
                        {loading
                          ? 'Connecting...'
                          : mode === 'claim-owner'
                          ? 'Claim Platform Owner & Continue'
                          : mode === 'signup'
                          ? 'Create Account'
                          : mode === 'reset-password'
                          ? 'Save New Password'
                          : mode === 'recover'
                          ? recoverTab === 'email'
                            ? 'Send Password Reset Link'
                            : recoverTab === 'code'
                            ? 'Reset Password with Code'
                            : 'Submit Recovery Request'
                          : mfaRequired
                          ? 'Verify & Sign In'
                          : 'Sign In'}
                        {!loading && <ArrowRight className="w-4 h-4" />}
                      </button>
                    </form>

                    {/* Friendly Cross-Navigation Links */}
                    <div className="mt-5 border-t border-white/10 pt-4 text-center text-xs text-slate-400">
                      {mode === 'login' && allowReg && (
                        <p>
                          New to Relay?{' '}
                          <button
                            type="button"
                            onClick={() => switchMode('signup')}
                            className="font-medium text-blue-400 hover:text-blue-300 hover:underline"
                          >
                            Create an account
                          </button>
                        </p>
                      )}
                      {mode === 'signup' && (
                        <p>
                          Already have an account?{' '}
                          <button
                            type="button"
                            onClick={() => switchMode('login')}
                            className="font-medium text-blue-400 hover:text-blue-300 hover:underline"
                          >
                            Sign in
                          </button>
                        </p>
                      )}
                      {(mode === 'recover' || mode === 'reset-password') && (
                        <p>
                          Remembered your password?{' '}
                          <button
                            type="button"
                            onClick={() => switchMode('login')}
                            className="font-medium text-blue-400 hover:text-blue-300 hover:underline"
                          >
                            Back to Sign In
                          </button>
                        </p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </section>

        {/* Below-the-fold Architecture & Capabilities */}
        <section id="capabilities" className="border-t border-white/10 py-14">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
              <div id="relay-boost" className="space-y-2">
                <Sparkles className="w-5 h-5 text-blue-400" />
                <h3 className="font-display text-base font-semibold text-white">01. Free Relay Boost</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Custom profile banners, animated avatar rings, visual effects, custom emojis, stickers, and soundboard
                  presets unlocked for every member with zero subscriptions.
                </p>
              </div>
              <div className="space-y-2">
                <Globe className="w-5 h-5 text-emerald-400" />
                <h3 className="font-display text-base font-semibold text-white">02. Global Messaging</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Instant WebSocket messaging and file sharing with friends, families, and communities anywhere in the
                  world with configurable language and date/time formats.
                </p>
              </div>
              <div id="governance" className="space-y-2">
                <Shield className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-base font-semibold text-white">03. Granular Staff Control</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  14 independent allow/deny moderator permissions managed solely by the Platform Owner, backed by
                  immutable audit logs, appeals, and protected badges.
                </p>
              </div>
              <div id="architecture" className="space-y-2">
                <Volume2 className="w-5 h-5 text-sky-400" />
                <h3 className="font-display text-base font-semibold text-white">04. 100% Free Open Stack</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Built on Express, SQLite, WebSockets, WebRTC P2P voice with public STUN, and scrypt password hashing.
                  Self-hostable with zero paid APIs.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/10 py-6 text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5" />
            <span>RELAY · Server-side RBAC · Encrypted Sessions · Zero Paywalls</span>
          </div>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-slate-300 transition-colors">
              Terms of Service
            </button>
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-slate-300 transition-colors">
              Privacy Policy
            </button>
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />
              Desktop & Mobile Web
            </span>
          </div>
        </div>
      </footer>

      {/* Terms of Service & Privacy Policy Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#10131C] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-white">
                {legalModal === 'terms' ? 'Relay Terms of Service' : 'Relay Privacy Policy'}
              </h3>
              <button onClick={() => setLegalModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            {legalModal === 'terms' ? (
              <div className="space-y-3 text-xs leading-relaxed text-slate-300 max-h-[60vh] overflow-y-auto pr-1">
                <p>
                  Welcome to Relay. By creating an account or participating in communities, you agree to communicate
                  respectfully and follow community guidelines worldwide.
                </p>
                <p>
                  <strong className="text-white">1. Free Access:</strong> Core communication and Relay Boost personalisation
                  features are provided without subscriptions or paywalls.
                </p>
                <p>
                  <strong className="text-white">2. Account Responsibility:</strong> Keep your password and recovery code
                  private. Platform staff and community moderators may enforce timeouts, suspensions, or bans for abuse,
                  spam, or harassment, with an in-app appeals process available.
                </p>
                <p>
                  <strong className="text-white">3. User Content:</strong> You retain ownership of messages and files you
                  upload while granting Relay permission to deliver them to your chosen channels and direct conversations.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed text-slate-300 max-h-[60vh] overflow-y-auto pr-1">
                <p>
                  Relay is built with privacy and data minimisation at its core across every region.
                </p>
                <p>
                  <strong className="text-white">1. Data We Store:</strong> We store your account credentials (hashed via
                  scrypt), profile preferences, messages, and community memberships inside the platform database.
                </p>
                <p>
                  <strong className="text-white">2. Session Security:</strong> Sessions are stored as SHA-256 hashes in
                  HttpOnly cookies and can be terminated anytime by signing out.
                </p>
                <p>
                  <strong className="text-white">3. Control & Visibility:</strong> You control who can message you or send
                  friend requests from User Settings → Privacy & Safety at any time.
                </p>
              </div>
            )}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
