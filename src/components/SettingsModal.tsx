import React, { useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Globe,
  Key,
  Laptop,
  Lock,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocalizedDateTime } from '../lib/time';
import { ProfileCardSurface, RelayAvatar } from './AvatarAndBadge';
import { ImageCropModal } from './ImageCropModal';
import type { AuthUser, PresenceStatus, ProfileCardVisibility, ProfileViewPrivacy, PublicUser } from '../types';

const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English (Default)', available: true },
  { code: 'es', label: 'Español (Translation Ready)', available: false },
  { code: 'fr', label: 'Français (Translation Ready)', available: false },
  { code: 'de', label: 'Deutsch (Translation Ready)', available: false },
  { code: 'pt', label: 'Português (Translation Ready)', available: false },
  { code: 'ja', label: '日本語 (Translation Ready)', available: false },
];

const LOCALE_OPTIONS = [
  { code: 'en-US', label: 'English (United States)' },
  { code: 'en-GB', label: 'English (United Kingdom)' },
  { code: 'en-CA', label: 'English (Canada)' },
  { code: 'en-AU', label: 'English (Australia)' },
  { code: 'fr-FR', label: 'Français (France)' },
  { code: 'es-ES', label: 'Español (España)' },
  { code: 'de-DE', label: 'Deutsch (Deutschland)' },
  { code: 'pt-BR', label: 'Português (Brasil)' },
  { code: 'ja-JP', label: '日本語 (日本)' },
  { code: 'ko-KR', label: '한국어 (대한민국)' },
  { code: 'zh-CN', label: '中文 (简体)' },
  { code: 'ar-AE', label: 'العربية' },
];

export function SettingsModal({
  currentUser,
  isDarkTheme,
  initialTab = 'account',
  blockedUsers = [],
  onRefreshSocial,
  onOpenProfile,
  onToggleTheme,
  onClose,
  onUserUpdated,
  onLogout,
}: {
  currentUser: AuthUser;
  isDarkTheme: boolean;
  initialTab?: 'account' | 'language' | 'privacy' | 'notifications' | 'security';
  blockedUsers?: PublicUser[];
  onRefreshSocial?: () => Promise<void>;
  onOpenProfile?: (userId: number) => void;
  onToggleTheme: () => void;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<'account' | 'language' | 'privacy' | 'notifications' | 'security'>(initialTab);
  const [displayName, setDisplayName] = useState(currentUser.profile.display_name);
  const [bio, setBio] = useState(currentUser.profile.bio);
  const [customStatus, setCustomStatus] = useState(currentUser.profile.custom_status);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.profile.avatar_url);
  const [phone, setPhone] = useState(currentUser.profile.phone || '');
  const [presence, setPresence] = useState<PresenceStatus>(currentUser.status_presence);

  const [language, setLanguage] = useState(currentUser.profile.language || 'en');
  const [locale, setLocale] = useState(currentUser.locale || 'en-US');
  const [dateFormat, setDateFormat] = useState<'auto' | 'mdy' | 'dmy' | 'ymd'>(currentUser.profile.date_format || 'auto');
  const [timeFormat, setTimeFormat] = useState<'auto' | '12h' | '24h'>(currentUser.profile.time_format || 'auto');

  const [privacyDm, setPrivacyDm] = useState(currentUser.profile.privacy_dm);
  const [privacyFriendReq, setPrivacyFriendReq] = useState(currentUser.profile.privacy_friend_req);
  const [privacyProfileView, setPrivacyProfileView] = useState<ProfileViewPrivacy>(
    currentUser.profile.privacy_profile_view || 'everyone'
  );
  const [profileCardVisibility, setProfileCardVisibility] = useState<ProfileCardVisibility>(
    currentUser.profile.profile_card_visibility || 'full'
  );
  const [showTimezone, setShowTimezone] = useState(currentUser.profile.show_timezone !== 0);
  const [previewViewerRole, setPreviewViewerRole] = useState<'stranger' | 'mutual' | 'friend' | 'blocked'>('stranger');

  const [showBlockSectionOnProfiles, setShowBlockSectionOnProfiles] = useState(
    currentUser.profile.theme_config?.blockSettings?.showBlockSectionOnProfiles !== false
  );
  const [defaultHideBlockedTheme, setDefaultHideBlockedTheme] = useState(
    currentUser.profile.theme_config?.blockSettings?.defaultHideBlockedTheme !== false
  );
  const [hideBlockedMessages, setHideBlockedMessages] = useState(
    Boolean(currentUser.profile.theme_config?.blockSettings?.hideBlockedMessages)
  );
  const [blockUsername, setBlockUsername] = useState('');
  const [blockBusy, setBlockBusy] = useState(false);

  const [soundNotif, setSoundNotif] = useState(currentUser.profile.sound_notifications !== 0);
  const [desktopNotif, setDesktopNotif] = useState(currentUser.profile.desktop_notifications !== 0);
  const [dndMode, setDndMode] = useState(currentUser.profile.dnd_mode !== 0);

  const [verifyCode, setVerifyCode] = useState('');
  const [newEmail, setNewEmail] = useState(currentUser.email);
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [generatedRecovery, setGeneratedRecovery] = useState<string | null>(null);

  // TOTP MFA state
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [mfaBackupCodes, setMfaBackupCodes] = useState<string[] | null>(null);
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');

  // Active sessions & security events
  const [sessions, setSessions] = useState<
    { id: number; device_label: string; ip_address: string; last_used_at: string; created_at: string; is_current: boolean }[]
  >([]);
  const [securityEvents, setSecurityEvents] = useState<
    { id: number; event_type: string; ip_address: string | null; details: string; created_at: string }[]
  >([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  // Account deletion state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [cropFile, setCropFile] = useState<File | null>(null);

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await api<{ sessions: any[]; events: any[] }>('/auth/sessions');
      setSessions(res.sessions || []);
      setSecurityEvents(res.events || []);
    } catch {}
    setLoadingSessions(false);
  };

  useEffect(() => {
    if (tab === 'security') {
      loadSessions();
    }
  }, [tab]);

  const saveProfileSettings = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await api<{ user: AuthUser }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: displayName,
          bio,
          custom_status: customStatus,
          avatar_url: avatarUrl,
          phone,
          status_presence: presence,
          language,
          locale,
          date_format: dateFormat,
          time_format: timeFormat,
          privacy_dm: privacyDm,
          privacy_friend_req: privacyFriendReq,
          privacy_profile_view: privacyProfileView,
          profile_card_visibility: profileCardVisibility,
          show_timezone: showTimezone,
          sound_notifications: soundNotif,
          desktop_notifications: desktopNotif,
          dnd_mode: dndMode,
          theme_config: {
            blockSettings: {
              showBlockSectionOnProfiles,
              defaultHideBlockedTheme,
              hideBlockedMessages,
            },
          },
        }),
      });
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: 'Settings saved successfully.' });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleBlockByUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = blockUsername.trim().replace(/^@/, '');
    if (!targetName) return;
    setBlockBusy(true);
    setMsg(null);
    try {
      const found = await api<{ users: PublicUser[] }>(`/users/search?q=${encodeURIComponent(targetName)}`);
      const exact = found.users.find((u) => u.username.toLowerCase() === targetName.toLowerCase());
      if (!exact) {
        setMsg({ type: 'err', text: `No user found with exact username @${targetName}.` });
        return;
      }
      await api(`/users/${exact.id}/block`, { method: 'POST' });
      setBlockUsername('');
      if (onRefreshSocial) await onRefreshSocial();
      setMsg({ type: 'ok', text: `Blocked @${exact.username}.` });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBlockBusy(false);
    }
  };

  const handleUnblockUser = async (userId: number, username: string) => {
    setBlockBusy(true);
    setMsg(null);
    try {
      await api(`/users/${userId}/block`, { method: 'DELETE' });
      if (onRefreshSocial) await onRefreshSocial();
      setMsg({ type: 'ok', text: `Unblocked @${username}.` });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBlockBusy(false);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    setCropFile(file);
    e.target.value = '';
  };

  const handleAvatarCropUploaded = async (url: string) => {
    setCropFile(null);
    try {
      setAvatarUrl(url);
      const res = await api<{ user: AuthUser }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatar_url: url }),
      });
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: 'Profile picture cropped, uploaded, and saved.' });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleRemoveAvatar = async () => {
    setMsg(null);
    try {
      setAvatarUrl('');
      const res = await api<{ user: AuthUser }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatar_url: '' }),
      });
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: 'Profile picture removed.' });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await api<{ user: AuthUser }>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCode }),
      });
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: 'Email verified.' });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleResendVerification = async () => {
    setMsg(null);
    try {
      const res = await api<{
        deliveredExternally?: boolean;
        deliveryError?: string;
      }>('/auth/resend-verification', { method: 'POST' });
      setMsg({
        type: res.deliveredExternally ? 'ok' : 'err',
        text: res.deliveredExternally
          ? `Verification email sent to ${currentUser.email}. Check your inbox.`
          : res.deliveryError
          ? `Email delivery failed: ${res.deliveryError}`
          : 'External email delivery is not configured yet on this server.',
      });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setMsg({ type: 'ok', text: 'Password updated.' });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleRegenRecovery = async () => {
    setMsg(null);
    try {
      const res = await api<{ recoveryCode: string }>('/auth/regenerate-recovery', { method: 'POST' });
      setGeneratedRecovery(res.recoveryCode);
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await api<{ user: AuthUser }>('/auth/change-email', {
        method: 'POST',
        body: JSON.stringify({ newEmail: newEmail.trim(), currentPassword: emailChangePassword }),
      });
      setEmailChangePassword('');
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: `Email updated to ${res.user.email}. Verification is required before resuming chat.` });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleStartMfa = async () => {
    setMsg(null);
    try {
      const res = await api<{ secret: string; otpauthUri: string }>('/auth/mfa/setup', { method: 'POST' });
      setMfaSetup(res);
      setMfaBackupCodes(null);
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await api<{ ok: boolean; backupCodes: string[]; user: AuthUser }>('/auth/mfa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: mfaConfirmCode.trim() }),
      });
      setMfaSetup(null);
      setMfaConfirmCode('');
      setMfaBackupCodes(res.backupCodes);
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: 'Two-factor authentication is now enabled. Save your backup codes below.' });
      loadSessions();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await api<{ ok: boolean; user: AuthUser }>('/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: mfaDisablePassword }),
      });
      setMfaDisablePassword('');
      setMfaBackupCodes(null);
      onUserUpdated(res.user);
      setMsg({ type: 'ok', text: 'Two-factor authentication disabled.' });
      loadSessions();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleRevokeSession = async (id: number) => {
    setMsg(null);
    try {
      const res = await api<{ ok: boolean; loggedOutCurrent?: boolean }>(`/auth/sessions/${id}`, { method: 'DELETE' });
      if (res.loggedOutCurrent) {
        onLogout();
        return;
      }
      loadSessions();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleRevokeOthers = async () => {
    setMsg(null);
    try {
      await api('/auth/sessions/revoke-others', { method: 'POST' });
      setMsg({ type: 'ok', text: 'Signed out all other devices.' });
      loadSessions();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleExportData = async () => {
    setMsg(null);
    try {
      const archive = await api<any>('/auth/export');
      const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `relay-account-${currentUser.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg({ type: 'ok', text: 'Account data exported.' });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api('/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onLogout();
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-xl border border-white/10 bg-[#0F121A] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Settings Nav */}
        <aside className="w-52 border-r border-white/10 bg-[#0B0D14] p-4 flex flex-col justify-between shrink-0">
          <div className="space-y-1">
            <p className="px-2.5 pb-2 text-xs font-semibold text-slate-400">User Settings</p>
            {[
              { id: 'account', label: 'My Account', icon: User },
              { id: 'language', label: 'Language & Formats', icon: Globe },
              { id: 'privacy', label: 'Privacy & Safety', icon: Shield },
              { id: 'notifications', label: 'Notifications & Theme', icon: Bell },
              { id: 'security', label: 'Security & Sessions', icon: Lock },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => { setTab(item.id as any); setMsg(null); }}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                    tab === item.id ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <button
            onClick={onLogout}
            className="w-full rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20"
          >
            Log Out
          </button>
        </aside>

        {/* Main Panel */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
            <h2 className="font-display text-base font-bold text-white capitalize">{tab.replace('-', ' ')}</h2>
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {msg && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  msg.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-red-500/30 bg-red-500/10 text-red-300'
                }`}
              >
                {msg.text}
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(currentUser.id)}
                    title="View your full profile"
                    className="rounded-full ring-2 ring-transparent hover:ring-blue-500/60 transition-all shrink-0"
                  >
                    <RelayAvatar user={{ ...currentUser, profile: { ...currentUser.profile, avatar_url: avatarUrl } }} size="lg" />
                  </button>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile?.(currentUser.id)}
                      className="text-left text-sm font-semibold text-white hover:underline"
                    >
                      @{currentUser.username} · {currentUser.email}
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenProfile(currentUser.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-600/15 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-600/25"
                        >
                          <Eye className="w-3.5 h-3.5" /> View My Profile
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" /> Upload Profile Picture
                        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={handleAvatarUpload} className="hidden" />
                      </label>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveAvatar}
                          className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-400 hover:text-red-300"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Display Name</label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Online Presence</label>
                    <select
                      value={presence}
                      onChange={(e) => setPresence(e.target.value as PresenceStatus)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                    >
                      <option value="online">Online</option>
                      <option value="idle">Idle</option>
                      <option value="dnd">Do Not Disturb</option>
                      <option value="offline">Appear Offline</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Custom Status</label>
                  <input
                    type="text"
                    value={customStatus}
                    onChange={(e) => setCustomStatus(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    International Phone Number <span className="text-slate-500">(optional)</span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 415 555 0199 or +44 20 7946 0958"
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white placeholder-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Biography</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                  />
                </div>

                <button
                  onClick={saveProfileSettings}
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Save Account Profile
                </button>
              </div>
            )}

            {tab === 'language' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Interface Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code} disabled={!l.available}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    English is currently active; Relay&apos;s formatting engine is structured for additional community translations.
                  </p>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Regional Number & Date Locale</label>
                  <select
                    value={locale}
                    onChange={(e) => setLocale(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                  >
                    {LOCALE_OPTIONS.map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Date Format</label>
                    <select
                      value={dateFormat}
                      onChange={(e) => setDateFormat(e.target.value as any)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                    >
                      <option value="auto">Automatic (Browser / Locale)</option>
                      <option value="dmy">DD/MM/YYYY (e.g. 26/11/2026)</option>
                      <option value="mdy">MM/DD/YYYY (e.g. 11/26/2026)</option>
                      <option value="ymd">YYYY-MM-DD (ISO 8601)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Time Format</label>
                    <select
                      value={timeFormat}
                      onChange={(e) => setTimeFormat(e.target.value as any)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white"
                    >
                      <option value="auto">Automatic (Locale Default)</option>
                      <option value="12h">12-Hour (AM / PM)</option>
                      <option value="24h">24-Hour (00:00 – 23:59)</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Timestamp Preview</span>
                  <span className="font-mono text-white">
                    {formatLocalizedDateTime(new Date().toISOString(), undefined, locale, {
                      locale,
                      dateFormat,
                      timeFormat,
                    })}
                  </span>
                </div>

                <button
                  onClick={saveProfileSettings}
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Save Language & Format Preferences
                </button>
              </div>
            )}

            {tab === 'privacy' && (() => {
              const previewAllowed =
                previewViewerRole === 'blocked'
                  ? false
                  : privacyProfileView === 'everyone'
                  ? true
                  : privacyProfileView === 'mutuals'
                  ? previewViewerRole === 'mutual' || previewViewerRole === 'friend'
                  : privacyProfileView === 'friends'
                  ? previewViewerRole === 'friend'
                  : false;

              const previewUser: PublicUser = !previewAllowed
                ? {
                    ...currentUser,
                    badges: [],
                    profile: {
                      ...currentUser.profile,
                      display_name: displayName || currentUser.profile.display_name,
                      bio: '',
                      custom_status: '',
                      banner_url: '',
                      accent_color: '#3B82F6',
                      profile_theme: 'obsidian',
                      profile_decoration: 'none',
                      profile_effect: 'none',
                      theme_config: {},
                    },
                  }
                : profileCardVisibility === 'minimal'
                ? {
                    ...currentUser,
                    profile: {
                      ...currentUser.profile,
                      display_name: displayName || currentUser.profile.display_name,
                      bio,
                      custom_status: customStatus,
                      banner_url: '',
                      accent_color: '#3B82F6',
                      profile_theme: 'obsidian',
                      profile_decoration: 'none',
                      profile_effect: 'none',
                      theme_config: {},
                    },
                  }
                : {
                    ...currentUser,
                    profile: {
                      ...currentUser.profile,
                      display_name: displayName || currentUser.profile.display_name,
                      bio,
                      custom_status: customStatus,
                    },
                  };

              return (
                <div className="space-y-5">
                  <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-4">
                    <div>
                      <h4 className="text-xs font-semibold text-white">Profile Visibility & How Others See You</h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Choose who can view your full profile details and whether others see your custom Relay Boost look or a clean standard card.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Who can view your full profile</label>
                        <select
                          value={privacyProfileView}
                          onChange={(e) => setPrivacyProfileView(e.target.value as ProfileViewPrivacy)}
                          className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-white"
                        >
                          <option value="everyone">Everyone on Relay</option>
                          <option value="mutuals">Friends & Shared Community Members</option>
                          <option value="friends">Friends Only</option>
                          <option value="nobody">Limited Card Only (Private)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-300 mb-1">How others see your profile card</label>
                        <select
                          value={profileCardVisibility}
                          onChange={(e) => setProfileCardVisibility(e.target.value as ProfileCardVisibility)}
                          className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-white"
                        >
                          <option value="full">Full Custom Look (Banner, Theme & Effects)</option>
                          <option value="minimal">Clean Standard Card (Hide Decorations & Banner)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Who can send you Direct Messages</label>
                        <select
                          value={privacyDm}
                          onChange={(e) => setPrivacyDm(e.target.value as any)}
                          className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-white"
                        >
                          <option value="everyone">Everyone on Relay</option>
                          <option value="friends">Friends Only</option>
                          <option value="nobody">Nobody</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Who can send you Friend Requests</label>
                        <select
                          value={privacyFriendReq}
                          onChange={(e) => setPrivacyFriendReq(e.target.value as any)}
                          className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-white"
                        >
                          <option value="everyone">Everyone</option>
                          <option value="mutuals">Mutual Community Members Only</option>
                          <option value="nobody">Nobody</option>
                        </select>
                      </div>
                    </div>

                    <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#10131C] px-3.5 py-2.5 text-xs cursor-pointer">
                      <span className="text-slate-200">Show your local timezone on your profile</span>
                      <input
                        type="checkbox"
                        checked={showTimezone}
                        onChange={(e) => setShowTimezone(e.target.checked)}
                        className="accent-blue-500"
                      />
                    </label>
                  </div>

                  {/* Live Visibility Preview */}
                  <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-blue-400" />
                        <span className="text-xs font-semibold text-white">Preview How Others See Your Profile</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {([
                          { id: 'stranger', label: 'Everyone' },
                          { id: 'mutual', label: 'Mutual Member' },
                          { id: 'friend', label: 'Friend' },
                          { id: 'blocked', label: 'Blocked' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPreviewViewerRole(opt.id)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              previewViewerRole === opt.id
                                ? 'bg-blue-600 text-white'
                                : 'bg-white/5 text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {!previewAllowed && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                        This viewer sees a restricted card only (bio, status, badges, banner, and custom theme are hidden).
                      </div>
                    )}
                    {previewAllowed && profileCardVisibility === 'minimal' && (
                      <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-[11px] text-blue-200">
                        Clean Standard Card mode is active: others see your name, bio, and badges without decorative banners or effects.
                      </div>
                    )}

                    <div className="max-w-sm mx-auto">
                      <ProfileCardSurface user={previewUser}>
                        {previewAllowed && previewUser.profile.bio ? (
                          <p className="mt-2 text-xs text-slate-200/90 leading-relaxed">{previewUser.profile.bio}</p>
                        ) : !previewAllowed ? (
                          <p className="mt-2 text-xs text-slate-400 italic">
                            Full profile restricted by privacy settings.
                          </p>
                        ) : null}
                      </ProfileCardSurface>
                    </div>
                  </div>

                  {/* Block & Viewer Settings (Only For You) */}
                  <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Ban className="w-4 h-4 text-amber-400" />
                          <h4 className="text-xs font-semibold text-white">Block Settings & Viewer Controls</h4>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Only visible to you — customize how blocks and other people&apos;s profiles appear on your screen.
                        </p>
                      </div>
                      <span className="rounded-md border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-300">
                        Only For You
                      </span>
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#10131C] px-3.5 py-2.5 text-xs cursor-pointer">
                        <span className="text-slate-200">Show easy Block &amp; View Settings panel on profile cards</span>
                        <input
                          type="checkbox"
                          checked={showBlockSectionOnProfiles}
                          onChange={(e) => setShowBlockSectionOnProfiles(e.target.checked)}
                          className="accent-blue-500"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#10131C] px-3.5 py-2.5 text-xs cursor-pointer">
                        <span className="text-slate-200">Hide custom themes &amp; effects on blocked/muted users (Only for you)</span>
                        <input
                          type="checkbox"
                          checked={defaultHideBlockedTheme}
                          onChange={(e) => setDefaultHideBlockedTheme(e.target.checked)}
                          className="accent-blue-500"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#10131C] px-3.5 py-2.5 text-xs cursor-pointer">
                        <span className="text-slate-200">Collapse messages from blocked users in channels (Only for you)</span>
                        <input
                          type="checkbox"
                          checked={hideBlockedMessages}
                          onChange={(e) => setHideBlockedMessages(e.target.checked)}
                          className="accent-blue-500"
                        />
                      </label>
                    </div>

                    <div className="border-t border-white/10 pt-3 space-y-2.5">
                      <form onSubmit={handleBlockByUsername} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={blockUsername}
                          onChange={(e) => setBlockUsername(e.target.value)}
                          placeholder="Block account by @username"
                          className="flex-1 rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white placeholder-slate-500"
                        />
                        <button
                          type="submit"
                          disabled={blockBusy || !blockUsername.trim()}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                        >
                          Block User
                        </button>
                      </form>

                      {blockedUsers.length === 0 ? (
                        <p className="text-[11px] text-slate-500">You have not blocked any accounts.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {blockedUsers.map((bu) => (
                            <div
                              key={bu.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <RelayAvatar user={bu} size="xs" showPresence={false} />
                                <div className="min-w-0">
                                  <span className="font-medium text-white truncate block">{bu.profile.display_name}</span>
                                  <span className="text-[11px] text-slate-400">@{bu.username}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {onOpenProfile && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onOpenProfile(bu.id);
                                    }}
                                    className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                                  >
                                    Inspect
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={blockBusy}
                                  onClick={() => handleUnblockUser(bu.id, bu.username)}
                                  className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/20"
                                >
                                  Unblock
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={saveProfileSettings}
                    disabled={saving}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Privacy & Block Preferences'}
                  </button>
                </div>
              );
            })()}

            {tab === 'notifications' && (
              <div className="space-y-3">
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-4 py-3 text-xs cursor-pointer">
                  <span className="text-slate-200">Notification Sounds</span>
                  <input type="checkbox" checked={soundNotif} onChange={(e) => setSoundNotif(e.target.checked)} className="accent-blue-500" />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-4 py-3 text-xs cursor-pointer">
                  <span className="text-slate-200">Browser Desktop Notifications</span>
                  <input
                    type="checkbox"
                    checked={desktopNotif}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setDesktopNotif(next);
                      if (next && 'Notification' in window && Notification.permission === 'default') {
                        Notification.requestPermission().catch(() => {});
                      }
                    }}
                    className="accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-4 py-3 text-xs cursor-pointer">
                  <span className="text-slate-200">Do Not Disturb (Silence alerts)</span>
                  <input type="checkbox" checked={dndMode} onChange={(e) => setDndMode(e.target.checked)} className="accent-blue-500" />
                </label>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-4 py-3 text-xs">
                  <span className="text-slate-200">Interface Contrast Theme</span>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10"
                  >
                    {isDarkTheme ? 'Obsidian Dark (Active)' : 'Slate Light (Active)'}
                  </button>
                </div>
                <button
                  onClick={saveProfileSettings}
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Save Notification Settings
                </button>
              </div>
            )}

            {tab === 'security' && (
              <div className="space-y-5">
                {/* Email & Change Email */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-white">Email Address</span>
                      <div className="text-[11px] text-slate-400">{currentUser.email}</div>
                    </div>
                    {currentUser.email_verified ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                      </span>
                    ) : (
                      <span className="text-xs text-amber-400">Pending Verification</span>
                    )}
                  </div>
                  {!currentUser.email_verified && (
                    <>
                      <form onSubmit={handleVerifyEmail} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={verifyCode}
                          onChange={(e) => setVerifyCode(e.target.value)}
                          placeholder="Enter verification code"
                          className="flex-1 rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white"
                        />
                        <button type="submit" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-500">
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={handleResendVerification}
                          className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                        >
                          Resend
                        </button>
                      </form>
                    </>
                  )}
                  <form onSubmit={handleChangeEmail} className="border-t border-white/10 pt-3 space-y-2">
                    <div className="text-[11px] font-medium text-slate-300">Change Email Address</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="New email address"
                        className="rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white"
                      />
                      <input
                        type="password"
                        required
                        value={emailChangePassword}
                        onChange={(e) => setEmailChangePassword(e.target.value)}
                        placeholder="Current password"
                        className="rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      Update Email & Re-verify
                    </button>
                  </form>
                </div>

                {/* Two-Factor Authentication (TOTP MFA) */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className={`w-4 h-4 ${currentUser.mfa_enabled ? 'text-emerald-400' : 'text-slate-400'}`} />
                      <div>
                        <div className="text-xs font-semibold text-white">Two-Factor Authentication (Authenticator App)</div>
                        <div className="text-[11px] text-slate-400">
                          {currentUser.mfa_enabled
                            ? 'Active — a 6-digit TOTP or backup code is required at sign-in.'
                            : 'Protect your account with standard TOTP authenticator apps (Google Authenticator, 1Password, Authy).'}
                        </div>
                      </div>
                    </div>
                    {!currentUser.mfa_enabled && !mfaSetup && (
                      <button
                        type="button"
                        onClick={handleStartMfa}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 shrink-0"
                      >
                        Enable 2FA
                      </button>
                    )}
                  </div>

                  {mfaSetup && (
                    <div className="rounded-lg border border-blue-500/25 bg-[#10131C] p-3.5 space-y-3 text-xs">
                      <p className="text-slate-300">
                        Add this secret key manually in your authenticator app or paste the <code className="text-blue-300">otpauth://</code> URI:
                      </p>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 rounded bg-[#090B10] px-2.5 py-1.5 border border-white/10">
                          <code className="font-mono text-white select-all">{mfaSetup.secret}</code>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(mfaSetup.secret)}
                            className="inline-flex items-center gap-1 text-[11px] text-blue-300 hover:text-white"
                          >
                            <Copy className="w-3 h-3" /> Copy Key
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 rounded bg-[#090B10] px-2.5 py-1.5 border border-white/10">
                          <code className="font-mono text-[11px] text-slate-400 truncate select-all">{mfaSetup.otpauthUri}</code>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(mfaSetup.otpauthUri)}
                            className="inline-flex items-center gap-1 text-[11px] text-blue-300 hover:text-white shrink-0"
                          >
                            <Copy className="w-3 h-3" /> Copy URI
                          </button>
                        </div>
                      </div>
                      <form onSubmit={handleEnableMfa} className="flex items-center gap-2">
                        <input
                          type="text"
                          required
                          value={mfaConfirmCode}
                          onChange={(e) => setMfaConfirmCode(e.target.value)}
                          placeholder="Enter 6-digit code to confirm"
                          className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-1.5 text-xs font-mono text-white"
                        />
                        <button type="submit" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500">
                          Activate 2FA
                        </button>
                        <button
                          type="button"
                          onClick={() => { setMfaSetup(null); setMfaConfirmCode(''); }}
                          className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
                        >
                          Cancel
                        </button>
                      </form>
                    </div>
                  )}

                  {mfaBackupCodes && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-emerald-300">Single-Use 2FA Backup Codes</span>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(mfaBackupCodes.join('\n'))}
                          className="inline-flex items-center gap-1 text-emerald-200 hover:text-white"
                        >
                          <Copy className="w-3 h-3" /> Copy All
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono text-[11px] text-white">
                        {mfaBackupCodes.map((c) => (
                          <div key={c} className="rounded bg-[#090B10] px-2 py-1 select-all">{c}</div>
                        ))}
                      </div>
                    </div>
                  )}

                  {currentUser.mfa_enabled && (
                    <form onSubmit={handleDisableMfa} className="flex items-center gap-2 pt-1">
                      <input
                        type="password"
                        required
                        value={mfaDisablePassword}
                        onChange={(e) => setMfaDisablePassword(e.target.value)}
                        placeholder="Confirm password to disable 2FA"
                        className="flex-1 rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                      >
                        Disable 2FA
                      </button>
                    </form>
                  )}
                </div>

                {/* Change Password & Recovery Code */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <form onSubmit={handleChangePassword} className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                    <h4 className="text-xs font-semibold text-white">Change Password</h4>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-white"
                    />
                    <button type="submit" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs text-white hover:bg-blue-500">
                      Update Password
                    </button>
                  </form>

                  <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">Account Recovery Code</span>
                        <button
                          type="button"
                          onClick={handleRegenRecovery}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                        >
                          <Key className="w-3 h-3" /> Rotate Code
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Generate a fresh single-use <code className="text-slate-200">RLY-</code> recovery code if you misplaced your previous one.
                      </p>
                      {generatedRecovery && (
                        <p className="text-xs text-emerald-300 font-mono select-all pt-1">
                          Save securely: {generatedRecovery}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleExportData}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Account Data (.json)
                    </button>
                  </div>
                </div>

                {/* Active Sessions & Devices */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Laptop className="w-4 h-4 text-blue-400" />
                      <span className="text-xs font-semibold text-white">Active Sessions & Devices</span>
                    </div>
                    {sessions.length > 1 && (
                      <button
                        type="button"
                        onClick={handleRevokeOthers}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                      >
                        Sign Out Other Devices
                      </button>
                    )}
                  </div>
                  {loadingSessions ? (
                    <p className="text-xs text-slate-500">Loading active sessions...</p>
                  ) : sessions.length === 0 ? (
                    <p className="text-xs text-slate-500">No session records found.</p>
                  ) : (
                    <div className="divide-y divide-white/5 text-xs">
                      {sessions.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-200">
                              {s.device_label} {s.is_current && <span className="text-emerald-400">(This device)</span>}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              IP {s.ip_address} · Last active{' '}
                              {formatLocalizedDateTime(s.last_used_at, currentUser.timezone, currentUser.locale)}
                            </div>
                          </div>
                          {!s.is_current && (
                            <button
                              type="button"
                              onClick={() => handleRevokeSession(s.id)}
                              className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:border-red-500/40 hover:text-red-300"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Security Events */}
                {securityEvents.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-2.5">
                    <h4 className="text-xs font-semibold text-white">Recent Login & Security History</h4>
                    <div className="max-h-40 overflow-y-auto divide-y divide-white/5 text-[11px]">
                      {securityEvents.slice(0, 12).map((ev) => (
                        <div key={ev.id} className="flex items-center justify-between gap-3 py-1.5">
                          <span className="text-slate-300 truncate">
                            <span className="font-medium text-white capitalize">{ev.event_type.replace(/_/g, ' ')}</span>
                            {ev.details ? ` — ${ev.details}` : ''}
                          </span>
                          <span className="font-mono text-slate-500 shrink-0">
                            {formatLocalizedDateTime(ev.created_at, currentUser.timezone, currentUser.locale)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Delete Account */}
                <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-red-300">Delete Account</div>
                      <div className="text-[11px] text-slate-400">
                        {currentUser.role === 'owner'
                          ? 'The sole Platform Owner account cannot be self-deleted.'
                          : 'Permanently delete your Relay account, profile, and active sessions.'}
                      </div>
                    </div>
                    {currentUser.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {deleteConfirmOpen ? 'Cancel' : 'Delete Account'}
                      </button>
                    )}
                  </div>
                  {deleteConfirmOpen && currentUser.role !== 'owner' && (
                    <form onSubmit={handleDeleteAccount} className="flex items-center gap-2 pt-1">
                      <input
                        type="password"
                        required
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="Enter password to permanently delete account"
                        className="flex-1 rounded-lg border border-red-500/30 bg-[#090B10] px-3 py-1.5 text-xs text-white"
                      />
                      <button type="submit" className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500">
                        Confirm Delete
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {cropFile && (
        <ImageCropModal
          file={cropFile}
          mode="avatar"
          onClose={() => setCropFile(null)}
          onUploaded={handleAvatarCropUploaded}
        />
      )}
    </div>
  );
}
