import React, { useEffect, useState } from 'react';
import { Award, Ban, Clock, Crown, Globe, Lock, Megaphone, Plus, Search, Settings, Shield, Trash2, UserCheck, UserMinus } from 'lucide-react';
import { api } from '../lib/api';
import { formatLocalizedDateTime } from '../lib/time';
import { BadgeGlyph, BadgeStrip, RelayAvatar } from './AvatarAndBadge';
import type { AuthUser, Badge, Community, ModerationLog, ModPermissionKey, PlatformSettings, PublicUser } from '../types';

const PERMISSION_LABELS: { key: ModPermissionKey; label: string; desc: string }[] = [
  { key: 'can_ban_users', label: 'Ban users', desc: 'Issue temporary or permanent account bans' },
  { key: 'can_unban_users', label: 'Unban users', desc: 'Lift active account bans and approve ban appeals' },
  { key: 'can_suspend_accounts', label: 'Suspend accounts', desc: 'Temporarily suspend access to Relay' },
  { key: 'can_unsuspend_accounts', label: 'Unsuspend accounts', desc: 'Restore suspended accounts' },
  { key: 'can_timeout_users', label: 'Timeout users', desc: 'Restrict messaging and voice temporarily' },
  { key: 'can_issue_warnings', label: 'Issue warnings', desc: 'Log official warnings on user accounts' },
  { key: 'can_delete_messages', label: 'Delete messages', desc: 'Remove inappropriate messages across channels' },
  { key: 'can_review_reports', label: 'Review reports', desc: 'Investigate, resolve, and review reports & appeals' },
  { key: 'can_add_badges', label: 'Add badges', desc: 'Assign non-protected community/platform badges' },
  { key: 'can_remove_badges', label: 'Remove badges', desc: 'Remove non-protected badges from accounts' },
  { key: 'can_manage_communities', label: 'Manage communities', desc: 'Assist with community oversight and channels' },
  { key: 'can_view_moderation_logs', label: 'View moderation logs', desc: 'Read immutable staff audit records' },
  { key: 'can_manage_moderators', label: 'Manage moderators', desc: 'Delegated moderator coordination (never overrides owner)' },
  { key: 'can_edit_platform_settings', label: 'Edit platform settings', desc: 'View/assist with platform policy toggles' },
];

export function OwnerControlPanel({
  currentUser,
  onSettingsUpdated,
}: {
  currentUser: AuthUser;
  onSettingsUpdated: () => Promise<void>;
}) {
  const [tab, setTab] = useState<'staff' | 'users' | 'badges' | 'platform' | 'communities'>('staff');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [communities, setCommunities] = useState<(Community & { member_count: number })[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    platform_name: 'RELAY',
    global_announcement: '',
    allow_registration: 'true',
    require_email_verification: 'false',
    max_upload_mb: '5',
    rate_limit_msgs_per_min: '40',
  });
  const [logs, setLogs] = useState<ModerationLog[]>([]);
  const [recoveryRequests, setRecoveryRequests] = useState<
    { id: number; identifier: string; contact_note: string; details: string; status: string; created_at: string }[]
  >([]);
  const [generatedResetLink, setGeneratedResetLink] = useState<string | null>(null);

  const [selectedModId, setSelectedModId] = useState<number | null>(null);
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newBadgeDesc, setNewBadgeDesc] = useState('');
  const [newBadgeColor, setNewBadgeColor] = useState('#3B82F6');
  const [newBadgeProtected, setNewBadgeProtected] = useState(false);

  const [badgeTargetUserId, setBadgeTargetUserId] = useState<string>('');
  const [badgeAssignId, setBadgeAssignId] = useState<string>('');
  const [userSearch, setUserSearch] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);
  const [busyUserAction, setBusyUserAction] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ configured: boolean; provider: string; fromAddress: string } | null>(null);
  const [testEmailTo, setTestEmailTo] = useState(currentUser.email);
  const [testingEmail, setTestingEmail] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = async () => {
    try {
      const res = await api<{
        users: PublicUser[];
        badges: Badge[];
        communities: any[];
        settings: PlatformSettings;
        logs: ModerationLog[];
        recoveryRequests?: any[];
        emailStatus?: { configured: boolean; provider: string; fromAddress: string };
      }>('/owner/overview');
      setUsers(res.users);
      setBadges(res.badges);
      setCommunities(res.communities);
      setSettings(res.settings);
      setLogs(res.logs);
      setRecoveryRequests(res.recoveryRequests || []);
      if (res.emailStatus) setEmailStatus(res.emailStatus);
      const firstMod = res.users.find((u) => u.role === 'moderator');
      if (firstMod && !selectedModId) setSelectedModId(firstMod.id);
    } catch {}
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const setStaffRole = async (userId: number, role: 'user' | 'moderator') => {
    setNotice(null);
    try {
      await api(`/owner/staff/${userId}/role`, {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      await loadOverview();
      if (role === 'moderator') setSelectedModId(userId);
      setNotice(`Account updated to ${role}.`);
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const toggleModPermission = async (mod: PublicUser, key: ModPermissionKey | 'is_disabled', nextVal: boolean) => {
    setNotice(null);
    try {
      await api(`/owner/staff/${mod.id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ [key]: nextVal }),
      });
      await loadOverview();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const setModLevel = async (mod: PublicUser, level: number) => {
    try {
      await api(`/owner/staff/${mod.id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ moderation_level: level }),
      });
      await loadOverview();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const createBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBadgeName.trim() || !newBadgeDesc.trim()) return;
    try {
      await api('/owner/badges', {
        method: 'POST',
        body: JSON.stringify({
          name: newBadgeName.trim(),
          description: newBadgeDesc.trim(),
          color: newBadgeColor,
          is_protected: newBadgeProtected,
          icon_key: newBadgeProtected ? 'shield-check' : 'award',
        }),
      });
      setNewBadgeName('');
      setNewBadgeDesc('');
      await loadOverview();
      setNotice('Official badge created.');
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const ownerAssignBadge = async (remove = false) => {
    if (!badgeTargetUserId || !badgeAssignId) return;
    try {
      await api(remove ? '/moderation/badges/remove' : '/moderation/badges/assign', {
        method: 'POST',
        body: JSON.stringify({ userId: Number(badgeTargetUserId), badgeId: Number(badgeAssignId) }),
      });
      await loadOverview();
      setNotice(remove ? 'Badge removed.' : 'Badge assigned.');
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const savePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/owner/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      await onSettingsUpdated();
      await loadOverview();
      setNotice('Global platform settings and announcement updated.');
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const deleteCommunity = async (id: number) => {
    try {
      await api(`/owner/communities/${id}`, { method: 'DELETE' });
      await loadOverview();
      await onSettingsUpdated();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const resolveRecoveryRequest = async (id: number, action: 'resolve' | 'dismiss') => {
    setNotice(null);
    setGeneratedResetLink(null);
    try {
      const res = await api<{ ok: boolean; resetLink?: string | null }>(`/owner/recovery-requests/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      if (res.resetLink) {
        const fullUrl = `${window.location.origin}${res.resetLink}`;
        setGeneratedResetLink(fullUrl);
        setNotice(`Generated 1-hour password reset link for request #${id}.`);
      } else {
        setNotice(action === 'dismiss' ? 'Recovery request dismissed.' : 'Recovery request marked resolved.');
      }
      await loadOverview();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const ownerAccountEnforce = async (user: PublicUser, type: 'suspension' | 'ban') => {
    setNotice(null);
    setBusyUserAction(true);
    try {
      await api('/moderation/enforce', {
        method: 'POST',
        body: JSON.stringify({
          userId: user.id,
          type,
          reason: actionReason.trim() || `${type === 'ban' ? 'Banned' : 'Suspended'} by Platform Owner`,
          durationMinutes: type === 'suspension' ? 1440 : null,
        }),
      });
      await loadOverview();
      setNotice(`@${user.username} has been ${type === 'ban' ? 'banned' : 'suspended for 24h'}.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setBusyUserAction(false);
    }
  };

  const ownerAccountRevoke = async (user: PublicUser) => {
    const revokeType =
      user.account_status === 'banned'
        ? 'ban'
        : user.account_status === 'suspended'
        ? 'suspension'
        : 'timeout';
    setNotice(null);
    setBusyUserAction(true);
    try {
      await api('/moderation/revoke', {
        method: 'POST',
        body: JSON.stringify({
          userId: user.id,
          type: revokeType,
          reason: actionReason.trim() || 'Account restored by Platform Owner',
        }),
      });
      await loadOverview();
      setNotice(`Restored @${user.username} to active status.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setBusyUserAction(false);
    }
  };

  const ownerDeleteAccount = async (user: PublicUser) => {
    setNotice(null);
    setBusyUserAction(true);
    try {
      await api(`/moderation/users/${user.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          reason: actionReason.trim() || 'Account permanently deleted by Platform Owner',
        }),
      });
      setConfirmDeleteUserId(null);
      await loadOverview();
      await onSettingsUpdated();
      setNotice(`Account @${user.username} permanently deleted.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setBusyUserAction(false);
    }
  };

  const ownerVerifyUserEmail = async (user: PublicUser) => {
    setNotice(null);
    setBusyUserAction(true);
    try {
      await api(`/owner/users/${user.id}/verify-email`, { method: 'POST' });
      await loadOverview();
      setNotice(`Marked @${user.username}'s email as verified.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setBusyUserAction(false);
    }
  };

  const sendOwnerTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setTestingEmail(true);
    try {
      const res = await api<{ ok: boolean; provider: string; to: string }>('/owner/test-email', {
        method: 'POST',
        body: JSON.stringify({ to: testEmailTo.trim() }),
      });
      setNotice(`Test email delivered to ${res.to} via ${res.provider.toUpperCase()}.`);
    } catch (err: any) {
      setNotice(err.message || 'Test email failed.');
    } finally {
      setTestingEmail(false);
    }
  };

  const moderators = users.filter((u) => u.role === 'moderator');
  const selectedMod = moderators.find((m) => m.id === selectedModId) || moderators[0] || null;
  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.profile.display_name.toLowerCase().includes(q) ||
      u.account_status.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-1 flex-col bg-[#090B10] min-h-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-amber-500/20 bg-[#10131C] px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <Crown className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="font-display text-sm font-bold text-white">Platform Owner Control Panel</h2>
            <p className="text-[11px] text-amber-300/80">
              Restricted to Platform Owner (@{currentUser.username}) · Final authority over staff, badges, and security
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#090B10] p-1 border border-white/10">
          {(
            [
              { id: 'staff', label: `Staff & Permissions (${moderators.length})` },
              { id: 'users', label: `All Users (${users.length})` },
              { id: 'badges', label: `Badges (${badges.length})` },
              { id: 'platform', label: 'Platform Settings' },
              { id: 'communities', label: 'Communities' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {notice && (
          <div className="max-w-6xl mx-auto rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            {notice}
          </div>
        )}

        {tab === 'staff' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-6xl mx-auto">
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-3">
                <h3 className="font-display text-sm font-semibold text-white">Active Moderators</h3>
                {moderators.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No moderators appointed yet. Promote any user below or from the All Users tab.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {moderators.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setSelectedModId(m.id)}
                        className={`w-full flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                          selectedMod?.id === m.id
                            ? 'border-amber-500/40 bg-amber-500/10 text-white'
                            : 'border-white/5 bg-[#090B10] text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <RelayAvatar user={m} size="xs" />
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{m.profile.display_name}</div>
                            <div className="text-[11px] text-slate-400">
                              @{m.username} · Level {m.permissions?.moderation_level || 1}
                              {m.permissions?.is_disabled ? ' · DISABLED' : ''}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-300">Promote User to Moderator</h4>
                <div className="max-h-56 overflow-y-auto divide-y divide-white/5">
                  {users
                    .filter((u) => u.role === 'user')
                    .map((u) => (
                      <div key={u.id} className="flex items-center justify-between py-2 text-xs">
                        <span className="text-slate-200 truncate">@{u.username}</span>
                        <button
                          onClick={() => setStaffRole(u.id, 'moderator')}
                          className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] text-white hover:bg-blue-500"
                        >
                          <UserCheck className="w-3 h-3" /> Appoint
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </div>

            {/* Individual 14-Permission Matrix */}
            <div className="lg:col-span-8">
              {!selectedMod ? (
                <div className="rounded-xl border border-white/10 bg-[#10131C] p-10 text-center text-xs text-slate-400">
                  Appoint or select a moderator to configure their individual allow/deny permissions.
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#10131C] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                    <div className="flex items-center gap-3">
                      <RelayAvatar user={selectedMod} size="md" />
                      <div>
                        <h3 className="font-display text-base font-bold text-white">
                          {selectedMod.profile.display_name} (@{selectedMod.username})
                        </h3>
                        <p className="text-xs text-slate-400">Individual Server-Enforced Moderator Capabilities</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={selectedMod.permissions?.moderation_level || 1}
                        onChange={(e) => setModLevel(selectedMod, Number(e.target.value))}
                        className="rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value={1}>Level 1 (Standard)</option>
                        <option value={2}>Level 2 (Senior)</option>
                        <option value={3}>Level 3 (Lead)</option>
                      </select>

                      <button
                        onClick={() =>
                          toggleModPermission(selectedMod, 'is_disabled', selectedMod.permissions?.is_disabled !== 1)
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                          selectedMod.permissions?.is_disabled === 1
                            ? 'bg-emerald-600 text-white'
                            : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                        }`}
                      >
                        {selectedMod.permissions?.is_disabled === 1 ? 'Enable Powers' : 'Disable Powers'}
                      </button>

                      <button
                        onClick={() => setStaffRole(selectedMod.id, 'user')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                      >
                        <UserMinus className="w-3.5 h-3.5" /> Demote
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PERMISSION_LABELS.map((perm) => {
                      const allowed = selectedMod.permissions?.[perm.key] === 1;
                      return (
                        <div
                          key={perm.key}
                          className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-white">{perm.label}</div>
                            <div className="text-[11px] text-slate-500 truncate">{perm.desc}</div>
                          </div>
                          <div className="flex items-center rounded-md border border-white/10 bg-[#10131C] p-0.5 shrink-0">
                            <button
                              onClick={() => toggleModPermission(selectedMod, perm.key, true)}
                              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                allowed ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Allow
                            </button>
                            <button
                              onClick={() => toggleModPermission(selectedMod, perm.key, false)}
                              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                !allowed ? 'bg-red-600/80 text-white' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Deny
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#10131C] p-3.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users by username, name, or status..."
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-8 pr-3 py-2 text-xs text-white"
                />
              </div>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Optional audit reason for ban / suspend / delete..."
                className="flex-1 min-w-[220px] rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="rounded-xl border border-white/10 bg-[#10131C] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 bg-[#090B10] text-slate-400">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Account Status</th>
                      <th className="px-4 py-3">Badges</th>
                      <th className="px-4 py-3 text-right">Staff Role Control</th>
                      <th className="px-4 py-3 text-right">Account Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-200">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-white">{u.profile.display_name}</div>
                          <div className="text-[11px] text-slate-400">@{u.username}</div>
                        </td>
                        <td className="px-4 py-3 capitalize">{u.role}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] capitalize ${
                              u.account_status === 'banned'
                                ? 'bg-red-500/20 text-red-300'
                                : u.account_status === 'suspended'
                                ? 'bg-amber-500/20 text-amber-300'
                                : u.account_status === 'timed_out'
                                ? 'bg-yellow-500/20 text-yellow-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {u.account_status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <BadgeStrip badges={u.badges} max={5} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          {u.role === 'owner' ? (
                            <span className="text-amber-400 font-medium">Platform Owner</span>
                          ) : u.role === 'moderator' ? (
                            <button
                              onClick={() => setStaffRole(u.id, 'user')}
                              className="rounded border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-300"
                            >
                              Demote to User
                            </button>
                          ) : (
                            <button
                              onClick={() => setStaffRole(u.id, 'moderator')}
                              className="rounded bg-blue-600 px-2.5 py-1 text-[11px] text-white hover:bg-blue-500"
                            >
                              Promote to Moderator
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {u.role === 'owner' ? (
                            <span className="text-[11px] text-slate-500">Protected</span>
                          ) : (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {u.email_verified === 0 && (
                                <button
                                  type="button"
                                  disabled={busyUserAction}
                                  onClick={() => ownerVerifyUserEmail(u)}
                                  className="inline-flex items-center gap-1 rounded border border-blue-500/30 bg-blue-500/15 px-2 py-1 text-[11px] text-blue-300 hover:bg-blue-500/25"
                                >
                                  <UserCheck className="w-3 h-3" /> Verify Email
                                </button>
                              )}
                              {u.account_status !== 'active' && (
                                <button
                                  type="button"
                                  disabled={busyUserAction}
                                  onClick={() => ownerAccountRevoke(u)}
                                  className="rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  Restore
                                </button>
                              )}
                              {u.account_status !== 'suspended' && u.account_status !== 'banned' && (
                                <button
                                  type="button"
                                  disabled={busyUserAction}
                                  onClick={() => ownerAccountEnforce(u, 'suspension')}
                                  className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20"
                                >
                                  <Clock className="w-3 h-3" /> Suspend
                                </button>
                              )}
                              {u.account_status !== 'banned' && (
                                <button
                                  type="button"
                                  disabled={busyUserAction}
                                  onClick={() => ownerAccountEnforce(u, 'ban')}
                                  className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/20"
                                >
                                  <Ban className="w-3 h-3" /> Ban
                                </button>
                              )}
                              {confirmDeleteUserId === u.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busyUserAction}
                                    onClick={() => ownerDeleteAccount(u)}
                                    className="rounded bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-500"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUserId(null)}
                                    className="rounded border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyUserAction}
                                  onClick={() => setConfirmDeleteUserId(u.id)}
                                  className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-600/15 px-2 py-1 text-[11px] text-red-200 hover:bg-red-600/25"
                                >
                                  <Trash2 className="w-3 h-3" /> Delete
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'badges' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-5">
              <form onSubmit={createBadge} className="rounded-xl border border-white/10 bg-[#10131C] p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-white">Create Official Badge</h3>
                <input
                  type="text"
                  required
                  value={newBadgeName}
                  onChange={(e) => setNewBadgeName(e.target.value)}
                  placeholder="Badge name (e.g. Security Researcher)"
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={newBadgeDesc}
                  onChange={(e) => setNewBadgeDesc(e.target.value)}
                  placeholder="Description..."
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={newBadgeColor}
                      onChange={(e) => setNewBadgeColor(e.target.value)}
                      className="h-8 w-10 rounded border border-white/10 bg-[#090B10] cursor-pointer"
                    />
                    <span className="font-mono text-xs text-slate-400">{newBadgeColor}</span>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newBadgeProtected}
                      onChange={(e) => setNewBadgeProtected(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Protected (Owner-only)
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-500"
                >
                  <Plus className="w-3.5 h-3.5" /> Create Official Badge
                </button>
              </form>

              <div className="rounded-xl border border-white/10 bg-[#10131C] p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-white">Assign / Remove Any Badge</h3>
                <select
                  value={badgeTargetUserId}
                  onChange={(e) => setBadgeTargetUserId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                >
                  <option value="">Select target user...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.profile.display_name} (@{u.username})
                    </option>
                  ))}
                </select>
                <select
                  value={badgeAssignId}
                  onChange={(e) => setBadgeAssignId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                >
                  <option value="">Select badge...</option>
                  {badges.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.is_protected ? '(Protected)' : ''}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => ownerAssignBadge(false)}
                    className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Assign Badge
                  </button>
                  <button
                    onClick={() => ownerAssignBadge(true)}
                    className="flex-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300 hover:bg-red-500/20"
                  >
                    Remove Badge
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#10131C] p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-white">Platform Badge Registry</h3>
              <div className="divide-y divide-white/5">
                {badges.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="rounded-lg border border-white/10 bg-[#090B10] p-2" style={{ color: b.color }}>
                        <BadgeGlyph iconKey={b.icon_key} className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="font-semibold text-white flex items-center gap-2">
                          <span>{b.name}</span>
                          {b.is_protected === 1 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                              <Lock className="w-3 h-3" /> Protected
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400">{b.description}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'platform' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <form onSubmit={savePlatformSettings} className="rounded-xl border border-white/10 bg-[#10131C] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-sm font-semibold text-white">Global Platform Controls & Announcements</h3>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1 flex items-center gap-1.5">
                  <Megaphone className="w-3.5 h-3.5 text-amber-400" /> Global Platform Announcement Banner
                </label>
                <input
                  type="text"
                  value={settings.global_announcement}
                  onChange={(e) => setSettings({ ...settings, global_announcement: e.target.value })}
                  placeholder="Leave blank to hide banner, or enter a global live broadcast..."
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Allow New Account Registration</label>
                  <select
                    value={settings.allow_registration}
                    onChange={(e) => setSettings({ ...settings, allow_registration: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                  >
                    <option value="true">Open Registration (Enabled)</option>
                    <option value="false">Invite / Existing Only (Disabled)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Max Upload File Size (MB)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={settings.max_upload_mb}
                    onChange={(e) => setSettings({ ...settings, max_upload_mb: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Message Rate Limit (per user / min)</label>
                  <input
                    type="number"
                    min={5}
                    max={200}
                    value={settings.rate_limit_msgs_per_min}
                    onChange={(e) => setSettings({ ...settings, rate_limit_msgs_per_min: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="rounded-lg bg-amber-600 px-5 py-2 text-xs font-medium text-white hover:bg-amber-500"
              >
                Save & Broadcast Settings
              </button>
            </form>

            <div className="rounded-xl border border-white/10 bg-[#10131C] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">Email Verification & Delivery</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Provider:{' '}
                    <strong className={emailStatus?.configured ? 'text-emerald-400 uppercase' : 'text-amber-300'}>
                      {emailStatus?.configured ? emailStatus.provider : 'Not Configured'}
                    </strong>{' '}
                    · Sender: <span className="text-slate-300">{emailStatus?.fromAddress || 'Not configured'}</span>
                  </p>
                </div>
              </div>
              {!emailStatus?.configured && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                  <p className="font-medium">External inbox delivery is not configured yet.</p>
                  <p className="text-amber-100/80">
                    For security, verification codes are never displayed on screen. To deliver real verification emails to users&apos; inboxes, configure either SMTP secrets (
                    <code className="font-mono">SMTP_HOST</code>, <code className="font-mono">SMTP_PORT</code>,{' '}
                    <code className="font-mono">SMTP_USER</code>, <code className="font-mono">SMTP_PASS</code>) or{' '}
                    <code className="font-mono">RESEND_API_KEY</code> (along with <code className="font-mono">RELAY_EMAIL_FROM</code> for the sender address).
                  </p>
                </div>
              )}
              <form onSubmit={sendOwnerTestEmail} className="flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  required
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="Recipient email for delivery test..."
                  className="flex-1 min-w-[220px] rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={testingEmail}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {testingEmail ? 'Sending...' : 'Send Test Email'}
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#10131C] p-6 space-y-3">
              <h3 className="font-display text-sm font-semibold text-white">Lost-Email Account Recovery Requests</h3>
              {generatedResetLink && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 space-y-1">
                  <div className="font-semibold">1-Hour Password Reset Link</div>
                  <div className="font-mono break-all select-all text-white">{generatedResetLink}</div>
                </div>
              )}
              {recoveryRequests.length === 0 ? (
                <p className="text-xs text-slate-500">No lost-email account recovery requests submitted.</p>
              ) : (
                <div className="divide-y divide-white/5 text-xs">
                  {recoveryRequests.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold text-white">
                          {r.identifier} · <span className="text-slate-400 font-normal">Contact: {r.contact_note}</span>
                        </div>
                        {r.details && <div className="text-slate-400 mt-0.5">{r.details}</div>}
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Status: <span className="capitalize text-slate-300">{r.status}</span> ·{' '}
                          {formatLocalizedDateTime(r.created_at, currentUser.timezone, currentUser.locale)}
                        </div>
                      </div>
                      {r.status === 'pending' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => resolveRecoveryRequest(r.id, 'resolve')}
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500"
                          >
                            Generate Reset Link
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveRecoveryRequest(r.id, 'dismiss')}
                            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#10131C] p-6">
              <h3 className="font-display text-sm font-semibold text-white mb-3">Recent Owner & Security Logs</h3>
              <div className="divide-y divide-white/5 text-xs">
                {logs.slice(0, 15).map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <span className="text-amber-400">@{l.moderator_username}</span>
                      <span className="mx-1.5 text-slate-500">·</span>
                      <span className="text-white">{l.action.replace(/_/g, ' ')}</span>
                      {l.reason && <span className="text-slate-400"> — {l.reason}</span>}
                    </div>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatLocalizedDateTime(l.created_at, currentUser.timezone, currentUser.locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'communities' && (
          <div className="max-w-5xl mx-auto divide-y divide-white/5 rounded-xl border border-white/10 bg-[#10131C] px-5">
            {communities.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-4 py-3.5 text-xs">
                <div>
                  <div className="font-semibold text-white">{c.name}</div>
                  <div className="text-slate-400">
                    {c.member_count} members · Invite: <code className="text-blue-300">{c.invite_code}</code>
                  </div>
                </div>
                <button
                  onClick={() => deleteCommunity(c.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Community
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
