import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle,
  Clock,
  FileWarning,
  Gavel,
  Search,
  Shield,
  ShieldOff,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocalizedDateTime } from '../lib/time';
import { BadgeStrip, RelayAvatar } from './AvatarAndBadge';
import type { Appeal, AuthUser, Badge, Enforcement, ModerationLog, ModPermissionKey, PublicUser, Report } from '../types';

export function ModerationDashboard({
  currentUser,
  initialFocusUserId,
}: {
  currentUser: AuthUser;
  initialFocusUserId?: number | null;
}) {
  const [tab, setTab] = useState<'overview' | 'users' | 'reports' | 'appeals' | 'logs'>(
    initialFocusUserId ? 'users' : 'overview'
  );
  const [stats, setStats] = useState<any>(null);
  const [recentLogs, setRecentLogs] = useState<ModerationLog[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<PublicUser | null>(null);
  const [userHistory, setUserHistory] = useState<{ enforcements: Enforcement[]; reports: any[] } | null>(null);

  const [reports, setReports] = useState<Report[]>([]);
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [logs, setLogs] = useState<ModerationLog[]>([]);
  const [badges, setBadges] = useState<Badge[]>([]);

  const [enfType, setEnfType] = useState<'warning' | 'timeout' | 'suspension' | 'ban'>('warning');
  const [enfReason, setEnfReason] = useState('');
  const [enfMinutes, setEnfMinutes] = useState('60');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hasPerm = (perm: ModPermissionKey) => {
    if (currentUser.role === 'owner') return true;
    if (currentUser.role !== 'moderator' || !currentUser.permissions || currentUser.permissions.is_disabled === 1) return false;
    return currentUser.permissions[perm] === 1;
  };

  const loadOverview = async () => {
    try {
      const res = await api<{ stats: any; recentLogs: ModerationLog[] }>('/moderation/overview');
      setStats(res.stats);
      setRecentLogs(res.recentLogs);
    } catch {}
  };

  const loadUsers = async (q = '') => {
    try {
      const res = await api<{ users: PublicUser[] }>(`/moderation/users?q=${encodeURIComponent(q)}`);
      setUsers(res.users);
      if (initialFocusUserId && !selectedUser) {
        const found = res.users.find((u) => u.id === initialFocusUserId);
        if (found) selectUserForInspection(found);
      }
    } catch {}
  };

  const selectUserForInspection = async (u: PublicUser) => {
    setSelectedUser(u);
    try {
      const hist = await api<{ enforcements: Enforcement[]; reports: any[] }>(`/moderation/users/${u.id}/history`);
      setUserHistory(hist);
    } catch {}
  };

  const loadReports = async () => {
    if (!hasPerm('can_review_reports')) return;
    try {
      const res = await api<{ reports: Report[] }>('/moderation/reports');
      setReports(res.reports);
    } catch {}
  };

  const loadAppeals = async () => {
    if (!hasPerm('can_review_reports')) return;
    try {
      const res = await api<{ appeals: Appeal[] }>('/moderation/appeals');
      setAppeals(res.appeals);
    } catch {}
  };

  const loadLogs = async () => {
    if (!hasPerm('can_view_moderation_logs')) return;
    try {
      const res = await api<{ logs: ModerationLog[] }>('/moderation/logs');
      setLogs(res.logs);
    } catch {}
  };

  useEffect(() => {
    loadOverview();
    loadUsers();
    loadReports();
    loadAppeals();
    loadLogs();
    api<{ badges: Badge[] }>('/badges').then((r) => setBadges(r.badges)).catch(() => {});
  }, []);

  const issueEnforcement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !enfReason.trim()) return;
    setFeedback(null);
    try {
      await api('/moderation/enforce', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUser.id,
          type: enfType,
          reason: enfReason.trim(),
          durationMinutes: enfType === 'warning' ? null : enfMinutes ? Number(enfMinutes) : null,
        }),
      });
      setFeedback({ type: 'ok', text: `Issued ${enfType} to @${selectedUser.username}.` });
      setEnfReason('');
      await loadUsers(userQuery);
      await selectUserForInspection(selectedUser);
      await loadOverview();
      await loadLogs();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const revokeEnforcement = async (userId: number, type: 'ban' | 'suspension' | 'timeout') => {
    setFeedback(null);
    try {
      await api('/moderation/revoke', {
        method: 'POST',
        body: JSON.stringify({ userId, type, reason: 'Revoked by staff' }),
      });
      setFeedback({ type: 'ok', text: `Revoked ${type}.` });
      await loadUsers(userQuery);
      if (selectedUser) await selectUserForInspection(selectedUser);
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const assignNonProtectedBadge = async (userId: number, badgeId: number) => {
    setFeedback(null);
    try {
      await api('/moderation/badges/assign', {
        method: 'POST',
        body: JSON.stringify({ userId, badgeId }),
      });
      setFeedback({ type: 'ok', text: 'Badge assigned.' });
      await loadUsers(userQuery);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const removeNonProtectedBadge = async (userId: number, badgeId: number) => {
    setFeedback(null);
    try {
      await api('/moderation/badges/remove', {
        method: 'POST',
        body: JSON.stringify({ userId, badgeId }),
      });
      setFeedback({ type: 'ok', text: 'Badge removed.' });
      await loadUsers(userQuery);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const updateReportStatus = async (reportId: number, status: string, resolution_notes?: string) => {
    try {
      await api(`/moderation/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolution_notes, assignToMe: true }),
      });
      await loadReports();
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const reviewAppeal = async (appealId: number, status: 'approved' | 'rejected') => {
    const notes = status === 'approved' ? 'Appeal approved by staff' : 'Appeal declined after review';
    try {
      await api(`/moderation/appeals/${appealId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reviewer_notes: notes }),
      });
      await loadAppeals();
      await loadOverview();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  return (
    <div className="flex flex-1 flex-col bg-[#0C0E15] min-h-0 overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#10131C] px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-blue-400" />
          <div>
            <h2 className="font-display text-sm font-bold text-white">Staff Moderation Dashboard</h2>
            <p className="text-[11px] text-slate-400">
              {currentUser.role === 'owner'
                ? 'Platform Owner · Full Moderation Authority'
                : `Moderator Level ${currentUser.permissions?.moderation_level || 1} · All actions audited`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#090B10] p-1 border border-white/5">
          {(
            [
              { id: 'overview', label: 'Overview', show: true },
              { id: 'users', label: 'Users & Enforce', show: true },
              { id: 'reports', label: `Reports (${reports.filter((r) => r.status === 'pending').length})`, show: hasPerm('can_review_reports') },
              { id: 'appeals', label: `Appeals (${appeals.filter((a) => a.status === 'pending').length})`, show: hasPerm('can_review_reports') },
              { id: 'logs', label: 'Audit Logs', show: hasPerm('can_view_moderation_logs') },
            ] as const
          )
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {feedback && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {tab === 'overview' && stats && (
          <div className="space-y-6 max-w-6xl mx-auto">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'Total Users', val: stats.totalUsers },
                { label: 'Online Now', val: stats.onlineUsers },
                { label: 'Communities', val: stats.totalCommunities },
                { label: 'Pending Reports', val: stats.pendingReports },
                { label: 'Active Bans', val: stats.activeBans },
                { label: 'Suspensions', val: stats.activeSuspensions },
                { label: 'Pending Appeals', val: stats.pendingAppeals },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-white/10 bg-[#10131C] p-4">
                  <div className="text-[11px] text-slate-400">{s.label}</div>
                  <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-white">{s.val}</div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#10131C] p-5">
              <h3 className="font-display text-sm font-semibold text-white mb-3">Recent Staff Activity</h3>
              <div className="divide-y divide-white/5 text-xs">
                {recentLogs.length === 0 ? (
                  <p className="py-4 text-slate-500">No moderation events recorded yet.</p>
                ) : (
                  recentLogs.map((l) => (
                    <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <span className="font-medium text-blue-400">@{l.moderator_username}</span>
                        <span className="mx-1.5 text-slate-500">·</span>
                        <span className="font-medium text-white">{l.action.replace(/_/g, ' ')}</span>
                        {l.target_username && <span className="text-slate-300"> on @{l.target_username}</span>}
                        {l.reason && <span className="text-slate-400"> — {l.reason}</span>}
                      </div>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatLocalizedDateTime(l.created_at, currentUser.timezone, currentUser.locale)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-6xl mx-auto">
            <div className="lg:col-span-5 space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadUsers(userQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Search username, display name..."
                    className="w-full rounded-lg border border-white/10 bg-[#10131C] pl-8 pr-3 py-2 text-xs text-white"
                  />
                </div>
                <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-xs text-white hover:bg-blue-500">
                  Search
                </button>
              </form>

              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#10131C] max-h-[62vh] overflow-y-auto">
                {users.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => selectUserForInspection(u)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/5 transition-colors ${
                      selectedUser?.id === u.id ? 'bg-blue-600/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RelayAvatar user={u} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-white truncate">{u.profile.display_name}</span>
                          <BadgeStrip badges={u.badges} max={3} />
                        </div>
                        <div className="text-[11px] text-slate-400">
                          @{u.username} · {u.role} · {u.account_status}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              {!selectedUser ? (
                <div className="rounded-xl border border-white/10 bg-[#10131C] p-10 text-center text-xs text-slate-400">
                  Select an account on the left to review history, apply enforcement, or manage permitted badges.
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#10131C] p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                    <div className="flex items-center gap-3">
                      <RelayAvatar user={selectedUser} size="md" />
                      <div>
                        <h3 className="font-display text-base font-bold text-white">{selectedUser.profile.display_name}</h3>
                        <p className="text-xs text-slate-400">
                          @{selectedUser.username} · Status: <strong className="text-white">{selectedUser.account_status}</strong>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedUser.account_status === 'banned' && hasPerm('can_unban_users') && (
                        <button
                          onClick={() => revokeEnforcement(selectedUser.id, 'ban')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white hover:bg-emerald-500"
                        >
                          Unban
                        </button>
                      )}
                      {selectedUser.account_status === 'suspended' && hasPerm('can_unsuspend_accounts') && (
                        <button
                          onClick={() => revokeEnforcement(selectedUser.id, 'suspension')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white hover:bg-emerald-500"
                        >
                          Unsuspend
                        </button>
                      )}
                      {selectedUser.account_status === 'timed_out' && hasPerm('can_timeout_users') && (
                        <button
                          onClick={() => revokeEnforcement(selectedUser.id, 'timeout')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white hover:bg-emerald-500"
                        >
                          Clear Timeout
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedUser.role !== 'owner' && selectedUser.id !== currentUser.id && (
                    <form onSubmit={issueEnforcement} className="space-y-3 border-b border-white/10 pb-5">
                      <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Gavel className="w-3.5 h-3.5 text-amber-400" /> Issue Enforcement Action
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={enfType}
                          onChange={(e) => setEnfType(e.target.value as any)}
                          className="rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                        >
                          {hasPerm('can_issue_warnings') && <option value="warning">Warning (Record)</option>}
                          {hasPerm('can_timeout_users') && <option value="timeout">Timeout (Mute messaging)</option>}
                          {hasPerm('can_suspend_accounts') && <option value="suspension">Suspend Account</option>}
                          {hasPerm('can_ban_users') && <option value="ban">Ban Account</option>}
                        </select>
                        {enfType !== 'warning' && (
                          <select
                            value={enfMinutes}
                            onChange={(e) => setEnfMinutes(e.target.value)}
                            className="rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                          >
                            <option value="15">15 Minutes</option>
                            <option value="60">1 Hour</option>
                            <option value="1440">24 Hours</option>
                            <option value="10080">7 Days</option>
                            <option value="">Permanent / Indefinite</option>
                          </select>
                        )}
                      </div>
                      <input
                        type="text"
                        required
                        value={enfReason}
                        onChange={(e) => setEnfReason(e.target.value)}
                        placeholder="Clear reason for audit log and user notice..."
                        className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-500"
                      >
                        Apply Enforcement
                      </button>
                    </form>
                  )}

                  {/* Permitted Badge Management */}
                  {(hasPerm('can_add_badges') || hasPerm('can_remove_badges')) && (
                    <div className="border-b border-white/10 pb-5 space-y-2">
                      <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-blue-400" /> Approved Badge Management
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Protected badges (Founder, Developer, Administrator, Verified) require Platform Owner authority.
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {badges
                          .filter((b) => currentUser.role === 'owner' || b.is_protected === 0)
                          .map((b) => {
                            const has = selectedUser.badges.some((ub) => ub.id === b.id);
                            return (
                              <button
                                key={b.id}
                                onClick={() =>
                                  has
                                    ? hasPerm('can_remove_badges') && removeNonProtectedBadge(selectedUser.id, b.id)
                                    : hasPerm('can_add_badges') && assignNonProtectedBadge(selectedUser.id, b.id)
                                }
                                className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                                  has
                                    ? 'border-blue-500/50 bg-blue-600/20 text-white'
                                    : 'border-white/10 bg-[#090B10] text-slate-400 hover:text-white'
                                }`}
                              >
                                {has ? '✓ ' : '+ '}
                                {b.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Account History */}
                  <div>
                    <h4 className="text-xs font-semibold text-white mb-2">Account Enforcement History</h4>
                    {!userHistory || userHistory.enforcements.length === 0 ? (
                      <p className="text-xs text-slate-500">Clean record — no prior warnings, timeouts, suspensions, or bans.</p>
                    ) : (
                      <div className="space-y-2">
                        {userHistory.enforcements.map((e) => (
                          <div key={e.id} className="rounded-lg border border-white/10 bg-[#090B10] p-3 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold uppercase text-amber-300">{e.type}</span>
                              <span className="font-mono tabular-nums text-slate-500">
                                {formatLocalizedDateTime(e.created_at, currentUser.timezone, currentUser.locale)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-200">{e.reason}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Issued by @{e.moderator_username} · {e.is_active ? 'Active' : 'Inactive / Revoked'}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="max-w-5xl mx-auto space-y-3">
            {reports.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#10131C] p-10 text-center text-xs text-slate-400">
                No user reports filed yet.
              </div>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileWarning className="w-4 h-4 text-amber-400" />
                      <span className="font-semibold text-white">Report #{r.id} · {r.category}</span>
                      <span className="text-slate-400">({r.status})</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatLocalizedDateTime(r.created_at, currentUser.timezone, currentUser.locale)}
                    </span>
                  </div>
                  <p className="text-slate-300">
                    Reporter: <strong>@{r.reporter_username}</strong>
                    {r.target_username && <> · Reported Account: <strong>@{r.target_username}</strong></>}
                  </p>
                  {r.message_excerpt && (
                    <div className="rounded bg-[#090B10] border border-white/5 p-2 text-slate-400">
                      Message: "{r.message_excerpt}"
                    </div>
                  )}
                  <p className="text-slate-200">{r.description}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      onClick={() => updateReportStatus(r.id, 'investigating', 'Assigned for review')}
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10"
                    >
                      Mark Investigating
                    </button>
                    <button
                      onClick={() => updateReportStatus(r.id, 'resolved', 'Reviewed and resolved')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white hover:bg-emerald-500"
                    >
                      Resolve
                    </button>
                    <button
                      onClick={() => updateReportStatus(r.id, 'dismissed', 'No policy violation found')}
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'appeals' && (
          <div className="max-w-5xl mx-auto space-y-3">
            {appeals.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#10131C] p-10 text-center text-xs text-slate-400">
                No appeals waiting for review.
              </div>
            ) : (
              appeals.map((a) => (
                <div key={a.id} className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      Appeal #{a.id} by @{a.username} ({a.enforcement_type})
                    </span>
                    <span className="text-slate-400 capitalize">{a.status}</span>
                  </div>
                  <p className="text-slate-400">Original enforcement: {a.enforcement_reason}</p>
                  <p className="text-slate-200">User appeal: {a.reason}</p>
                  {a.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        onClick={() => reviewAppeal(a.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white hover:bg-emerald-500"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Approve & Restore
                      </button>
                      <button
                        onClick={() => reviewAppeal(a.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600/20 border border-red-500/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-600/30"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject Appeal
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'logs' && (
          <div className="max-w-6xl mx-auto rounded-xl border border-white/10 bg-[#10131C] overflow-hidden">
            <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Immutable Moderation Audit Log</span>
              <span className="text-[11px] text-slate-400">Append-only · Protected against edits</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-[#090B10] text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Time</th>
                    <th className="px-4 py-2.5 font-medium">Staff</th>
                    <th className="px-4 py-2.5 font-medium">Action</th>
                    <th className="px-4 py-2.5 font-medium">Target</th>
                    <th className="px-4 py-2.5 font-medium">Duration</th>
                    <th className="px-4 py-2.5 font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatLocalizedDateTime(l.created_at, currentUser.timezone, currentUser.locale)}
                      </td>
                      <td className="px-4 py-2.5 text-blue-400">@{l.moderator_username}</td>
                      <td className="px-4 py-2.5 font-medium text-white">{l.action.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-2.5">{l.target_username ? `@${l.target_username}` : '—'}</td>
                      <td className="px-4 py-2.5 font-mono">{l.duration_label || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-400 max-w-xs truncate">{l.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
