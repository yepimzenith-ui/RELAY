import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Check,
  Compass,
  Plus,
  Search,
  Sparkles,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, uploadFile } from '../lib/api';
import { PROFILE_THEMES, RelayAvatar } from './AvatarAndBadge';
import { RelayLogo } from './RelayLogo';
import type { AuthUser, Community, PublicUser } from '../types';

const STATUS_SUGGESTIONS = [
  'Online globally',
  'Open to chat',
  'Building something new',
  'Listening in voice',
  'Focused',
];

const ACCENT_SWATCHES = ['#3B82F6', '#0EA5E9', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];

const THEME_LABELS: { id: AuthUser['profile']['profile_theme']; label: string; subtitle: string }[] = [
  { id: 'obsidian', label: 'Obsidian', subtitle: 'Clean dark slate' },
  { id: 'cobalt', label: 'Cobalt', subtitle: 'Deep sapphire glow' },
  { id: 'emerald', label: 'Emerald', subtitle: 'Calm forest contrast' },
  { id: 'amber', label: 'Amber', subtitle: 'Warm dusk gold' },
  { id: 'aurora', label: 'Aurora', subtitle: 'Atmospheric sky' },
];

export function OnboardingModal({
  currentUser,
  discoverCommunities,
  onComplete,
  onOpenRelayBoost,
  onOpenCreateCommunity,
  onRefreshAll,
}: {
  currentUser: AuthUser;
  discoverCommunities: Community[];
  onComplete: (updatedUser: AuthUser) => void;
  onOpenRelayBoost: () => void;
  onOpenCreateCommunity: () => void;
  onRefreshAll: () => Promise<void>;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(currentUser.profile.display_name || currentUser.username);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.profile.avatar_url || '');
  const [customStatus, setCustomStatus] = useState(currentUser.profile.custom_status || 'Online globally');
  const [profileTheme, setProfileTheme] = useState(currentUser.profile.profile_theme || 'obsidian');
  const [accentColor, setAccentColor] = useState(currentUser.profile.accent_color || '#3B82F6');

  const [friendQuery, setFriendQuery] = useState('');
  const [userResults, setUserResults] = useState<PublicUser[]>([]);
  const [sentRequests, setSentRequests] = useState<number[]>([]);
  const [joinedIds, setJoinedIds] = useState<number[]>(
    discoverCommunities.filter((c) => c.is_member).map((c) => c.id)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ users: PublicUser[] }>('/users/search?q=')
      .then((res) => setUserResults(res.users.filter((u) => u.id !== currentUser.id).slice(0, 6)))
      .catch(() => {});
  }, [currentUser.id]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const uploaded = await uploadFile(file);
      setAvatarUrl(uploaded.url);
    } catch (err: any) {
      setError(err.message || 'Failed to upload profile picture.');
    }
  };

  const searchPeople = async (q: string) => {
    setFriendQuery(q);
    try {
      const res = await api<{ users: PublicUser[] }>(`/users/search?q=${encodeURIComponent(q)}`);
      setUserResults(res.users.filter((u) => u.id !== currentUser.id).slice(0, 6));
    } catch {}
  };

  const addFriend = async (userId: number) => {
    try {
      await api('/friends/request', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setSentRequests((prev) => [...prev, userId]);
      await onRefreshAll();
    } catch {}
  };

  const joinCommunity = async (communityId: number) => {
    try {
      await api('/communities/join', {
        method: 'POST',
        body: JSON.stringify({ communityId }),
      });
      setJoinedIds((prev) => (prev.includes(communityId) ? prev : [...prev, communityId]));
      await onRefreshAll();
    } catch {}
  };

  const finishOnboarding = async (saveChoices: boolean, openBoostAfter = false, openCreateAfter = false) => {
    setSaving(true);
    setError(null);
    try {
      const payload = saveChoices
        ? {
            display_name: displayName.trim() || currentUser.username,
            avatar_url: avatarUrl,
            custom_status: customStatus,
            profile_theme: profileTheme,
            accent_color: accentColor,
            onboarding_completed: 1,
          }
        : { onboarding_completed: 1 };

      const res = await api<{ user: AuthUser }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      onComplete(res.user);
      if (openBoostAfter) onOpenRelayBoost();
      if (openCreateAfter) onOpenCreateCommunity();
    } catch (err: any) {
      setError(err.message || 'Could not save onboarding progress.');
    } finally {
      setSaving(false);
    }
  };

  const previewUser: AuthUser = {
    ...currentUser,
    profile: {
      ...currentUser.profile,
      display_name: displayName || currentUser.username,
      avatar_url: avatarUrl,
      custom_status: customStatus,
      profile_theme: profileTheme,
      accent_color: accentColor,
    },
  };

  const activeThemeStyle = PROFILE_THEMES[profileTheme] || PROFILE_THEMES.obsidian;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F121A] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0B0E15] px-6 py-4">
          <div className="flex items-center gap-3">
            <RelayLogo size={30} />
            <div>
              <h2 className="font-display text-base font-bold text-white">Welcome to Relay, {displayName || currentUser.username}</h2>
              <p className="text-xs text-slate-400">
                Optional setup — personalise your space now or skip anytime.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => finishOnboarding(false)}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              Skip for now
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 border-b border-white/10 bg-[#0B0E15]/60 text-xs">
          {[
            { id: 1, label: '1. Identity & Status' },
            { id: 2, label: '2. Theme & Relay Boost' },
            { id: 3, label: '3. Friends & Spaces' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id as 1 | 2 | 3)}
              className={`py-2.5 px-3 font-medium text-center border-b-2 transition-colors ${
                step === s.id
                  ? 'border-blue-500 text-white bg-blue-500/5'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                <div className="flex flex-col sm:flex-row items-center gap-5 rounded-xl border border-white/10 bg-[#090B10] p-4">
                  <RelayAvatar user={previewUser} size="xl" />
                  <div className="flex-1 space-y-2 text-center sm:text-left">
                    <div className="text-sm font-semibold text-white">Choose how you appear on Relay</div>
                    <p className="text-xs text-slate-400">
                      Upload a profile picture and pick a friendly display name. You can update these anytime.
                    </p>
                    <label className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5 text-blue-400" />
                      {avatarUrl ? 'Change Profile Picture' : 'Upload Profile Picture'}
                      <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Display Name</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="How friends see your name"
                    maxLength={40}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Choose a Status</label>
                  <input
                    type="text"
                    value={customStatus}
                    onChange={(e) => setCustomStatus(e.target.value)}
                    placeholder="What are you up to?"
                    maxLength={80}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {STATUS_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setCustomStatus(s)}
                        className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                          customStatus === s
                            ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                            : 'border-white/10 bg-[#090B10] text-slate-400 hover:text-white'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                {/* Live Theme Preview Card */}
                <div className={`overflow-hidden rounded-xl border ${activeThemeStyle.border} ${activeThemeStyle.bg} p-4`}>
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <RelayAvatar user={previewUser} size="lg" />
                      <div>
                        <div className="text-base font-bold text-white">{previewUser.profile.display_name}</div>
                        <div className="text-xs text-slate-400">@{currentUser.username}</div>
                        {customStatus && <div className="mt-0.5 text-xs text-slate-200">{customStatus}</div>}
                      </div>
                    </div>
                    <span
                      className="h-6 w-6 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: accentColor }}
                      title="Selected accent colour"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-2">Starter Profile Theme</label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {THEME_LABELS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setProfileTheme(t.id)}
                        className={`rounded-lg border p-2.5 text-left transition-colors ${
                          profileTheme === t.id
                            ? 'border-blue-500 bg-blue-600/15 text-white'
                            : 'border-white/10 bg-[#090B10] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-xs font-semibold">{t.label}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{t.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-2">Accent Colour</label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setAccentColor(hex)}
                        className={`h-8 w-8 rounded-full border-2 transition-transform ${
                          accentColor === hex ? 'border-white scale-110' : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Select accent color ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                      <Sparkles className="w-4 h-4" /> Relay Boost — Free for Everyone
                    </div>
                    <p className="mt-1 text-xs text-slate-300">
                      Unlock animated avatar rings, custom banners, profile effects, custom emojis, stickers, and voice soundboards at zero cost.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => finishOnboarding(true, true, false)}
                    className="rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
                  >
                    Explore Relay Boost
                  </button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                {/* Find Friends */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Users className="w-4 h-4 text-blue-400" />
                      <span>Find Friends on Relay</span>
                    </div>
                    <div className="relative w-48">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                      <input
                        type="text"
                        value={friendQuery}
                        onChange={(e) => searchPeople(e.target.value)}
                        placeholder="Search username..."
                        className="w-full rounded-lg border border-white/10 bg-[#10131C] pl-8 pr-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  {userResults.length === 0 ? (
                    <p className="text-xs text-slate-500">No other accounts found yet. Invite friends anytime using your username @{currentUser.username}.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {userResults.map((u) => {
                        const sent = sentRequests.includes(u.id);
                        return (
                          <div key={u.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#10131C] px-3 py-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <RelayAvatar user={u} size="xs" />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-white truncate">{u.profile.display_name}</div>
                                <div className="text-[11px] text-slate-400 truncate">@{u.username}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={sent}
                              onClick={() => addFriend(u.id)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                                sent
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-blue-600 text-white hover:bg-blue-500'
                              }`}
                            >
                              {sent ? 'Sent' : <span className="inline-flex items-center gap-1"><UserPlus className="w-3 h-3" /> Add</span>}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Join or Create Community */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Compass className="w-4 h-4 text-emerald-400" />
                      <span>Communities & Spaces</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => finishOnboarding(true, false, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10"
                    >
                      <Plus className="w-3.5 h-3.5 text-blue-400" /> Create Community
                    </button>
                  </div>
                  <div className="space-y-2">
                    {discoverCommunities.slice(0, 4).map((c) => {
                      const joined = joinedIds.includes(c.id);
                      return (
                        <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-[#10131C] px-3 py-2.5">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{c.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">{c.description}</div>
                          </div>
                          <button
                            type="button"
                            disabled={joined}
                            onClick={() => joinCommunity(c.id)}
                            className={`rounded-md px-3 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                              joined
                                ? 'bg-emerald-500/15 text-emerald-300 inline-flex items-center gap-1'
                                : 'bg-blue-600 text-white hover:bg-blue-500'
                            }`}
                          >
                            {joined ? (
                              <>
                                <Check className="w-3 h-3" /> Joined
                              </>
                            ) : (
                              'Join'
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#0B0E15] px-6 py-4">
          <div className="text-xs text-slate-500">Step {step} of 3</div>
          <div className="flex items-center gap-2.5">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
              >
                Back
              </button>
            )}
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
              >
                Continue
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => finishOnboarding(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                {saving ? 'Saving...' : 'Finish & Enter Relay'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
