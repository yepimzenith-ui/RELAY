import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle,
  Clock,
  Eye,
  FileWarning,
  Gavel,
  MessageSquare,
  Search,
  Shield,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocalizedDateTime } from '../lib/time';
import { BadgeStrip, RelayAvatar } from './AvatarAndBadge';
import type { Appeal, AuthUser, Badge, Enforcement, ModerationLog, ModPermissionKey, PublicUser, Report } from '../types';

interface InspectableMessage {
  id: number;
  channel_id?: number | null;
  conversation_id?: number | null;
  author_id: number;
  content: string;
  attachments_json?: string | null;
  gif_url?: string | null;
  deleted_at?: string | null;
  created_at: string;
  author_username: string;
  author_display_name?: string | null;
  channel_name?: string | null;
  community_name?: string | null;
  conversation_type?: string | null;
  conversation_name?: string | null;
  conversation_participants?: { id: number; username: string; display_name?: string | null }[];
}

interface ModerationConversation {
  id: number;
  type: 'dm' | 'group';
  name?: string | null;
  created_at: string;
  message_count: number;
  participants: { id: number; username: string; display_name?: string | null }[];
  last_message?: {
    id: number;
    content: string;
    deleted_at?: string | null;
    created_at: string;
    author_username: string;
  } | null;
}

interface ThreadContextData {
  thread: {
    type: 'channel' | 'conversation';
    channelId?: number;
    channelName?: string;
    communityName?: string | null;
    conversationId?: number;
    conversationType?: string;
    conversationName?: string | null;
    participants?: { id: number; username: string; display_name?: string | null }[];
  };
  messages: InspectableMessage[];
}

interface ReportContextData {
  reportedMessage: InspectableMessage | null;
  surroundingMessages: InspectableMessage[];
  targetUserMessages: InspectableMessage[];
}

function parseAttachments(raw?: string | null): { name?: string; url: string; mime?: string }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ModerationDashboard({
  currentUser,
  initialFocusUserId,
}: {
  currentUser: AuthUser;
  initialFocusUserId?: number | null;
}) {
  const [tab, setTab] = useState<'overview' | 'users' | 'messages' | 'reports' | 'appeals' | 'logs'>(
    initialFocusUserId ? 'users' : 'overview'
  );
  const [stats, setStats] = useState<any>(null);
  const [recentLogs, setRecentLogs] = useState<ModerationLog[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<PublicUser | null>(null);
  const [userHistory, setUserHistory] = useState<{ enforcements: Enforcement[]; reports: any[] } | null>(null);
  const [userMessages, setUserMessages] = useState<InspectableMessage[]>([]);
  const [loadingUserMessages, setLoadingUserMessages] = useState(false);

  const [msgViewMode, setMsgViewMode] = useState<'stream' | 'conversations'>('stream');
  const [msgScope, setMsgScope] = useState<'all' | 'channels' | 'dms'>('all');
  const [msgQuery, setMsgQuery] = useState('');
  const [msgFilterUser, setMsgFilterUser] = useState<{ id: number; username: string } | null>(null);
  const [platformMessages, setPlatformMessages] = useState<InspectableMessage[]>([]);
  const [hasMorePlatformMessages, setHasMorePlatformMessages] = useState(false);
  const [loadingPlatformMessages, setLoadingPlatformMessages] = useState(false);
  const [platformConversations, setPlatformConversations] = useState<ModerationConversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [activeThread, setActiveThread] = useState<ThreadContextData | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [highlightThreadMsgId, setHighlightThreadMsgId] = useState<number | null>(null);

  const [reports, setReports] = useState<Report[]>([]);
  const [expandedReportIds, setExpandedReportIds] = useState<Record<number, boolean>>({});
  const [reportContexts, setReportContexts] = useState<Record<number, ReportContextData>>({});
  const [loadingReportContext, setLoadingReportContext] = useState<Record<number, boolean>>({});
  const [confirmDeleteReportUserId, setConfirmDeleteReportUserId] = useState<number | null>(null);

  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [logs, setLogs] = useState<ModerationLog[]>([]);
  const [badges, setBadges] = useState<Badge[]>([]);

  const hasPerm = (perm: ModPermissionKey) => {
    if (currentUser.role === 'owner') return true;
    if (currentUser.role !== 'moderator' || !currentUser.permissions || currentUser.permissions.is_disabled === 1) return false;
    return currentUser.permissions[perm] === 1;
  };

  const defaultEnfType: 'warning' | 'timeout' | 'suspension' | 'ban' = hasPerm('can_issue_warnings')
    ? 'warning'
    : hasPerm('can_timeout_users')
    ? 'timeout'
    : hasPerm('can_suspend_accounts')
    ? 'suspension'
    : 'ban';

  const [enfType, setEnfType] = useState<'warning' | 'timeout' | 'suspension' | 'ban'>(defaultEnfType);
  const [enfReason, setEnfReason] = useState('');
  const [enfMinutes, setEnfMinutes] = useState('60');

  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canIssueAnyEnforcement =
    hasPerm('can_issue_warnings') ||
    hasPerm('can_timeout_users') ||
    hasPerm('can_suspend_accounts') ||
    hasPerm('can_ban_users');

  const canInspectMessages =
    currentUser.role === 'owner' ||
    (currentUser.role === 'moderator' && currentUser.permissions?.is_disabled !== 1);

  const canDeleteTargetAccount = (targetRole?: string | null, targetId?: number | null) => {
    if (!targetId || targetId === currentUser.id || targetRole === 'owner') return false;
    if (currentUser.role === 'owner') return true;
    return hasPerm('can_ban_users') && hasPerm('can_suspend_accounts') && targetRole !== 'moderator';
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
      if (selectedUser) {
        const refreshed = res.users.find((u) => u.id === selectedUser.id);
        if (refreshed) setSelectedUser(refreshed);
      } else if (initialFocusUserId) {
        const found = res.users.find((u) => u.id === initialFocusUserId);
        if (found) selectUserForInspection(found);
      }
      return res.users;
    } catch {
      return [] as PublicUser[];
    }
  };

  const selectUserForInspection = async (u: PublicUser) => {
    setSelectedUser(u);
    setConfirmDeleteAccount(false);
    setDeleteReason('');
    setUserMessages([]);
    try {
      const hist = await api<{ enforcements: Enforcement[]; reports: any[] }>(`/moderation/users/${u.id}/history`);
      setUserHistory(hist);
    } catch {}
    if (canInspectMessages) {
      setLoadingUserMessages(true);
      try {
        const res = await api<{ messages: InspectableMessage[] }>(`/moderation/users/${u.id}/messages`);
        setUserMessages(res.messages);
      } catch {
        setUserMessages([]);
      } finally {
        setLoadingUserMessages(false);
      }
    }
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

  const loadPlatformMessages = async (opts?: {
    reset?: boolean;
    beforeId?: number;
    q?: string;
    scope?: 'all' | 'channels' | 'dms';
    userId?: number | null;
  }) => {
    const q = opts?.q !== undefined ? opts.q : msgQuery;
    const scope = opts?.scope !== undefined ? opts.scope : msgScope;
    const userId = opts?.userId !== undefined ? opts.userId : msgFilterUser?.id ?? null;
    const reset = opts?.reset !== false;

    setLoadingPlatformMessages(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      qs.set('scope', scope);
      if (userId) qs.set('userId', String(userId));
      if (!reset && opts?.beforeId) qs.set('beforeId', String(opts.beforeId));
      qs.set('limit', '50');
      const res = await api<{ messages: InspectableMessage[]; hasMore: boolean }>(`/moderation/messages?${qs.toString()}`);
      setPlatformMessages((prev) => (reset ? res.messages : [...prev, ...res.messages]));
      setHasMorePlatformMessages(res.hasMore);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Could not load platform messages.' });
    } finally {
      setLoadingPlatformMessages(false);
    }
  };

  const loadPlatformConversations = async (q?: string) => {
    const search = q !== undefined ? q : msgQuery;
    setLoadingConversations(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      const res = await api<{ conversations: ModerationConversation[] }>(`/moderation/conversations?${qs.toString()}`);
      setPlatformConversations(res.conversations);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Could not load conversations.' });
    } finally {
      setLoadingConversations(false);
    }
  };

  const openThreadForMessage = async (target: {
    channel_id?: number | null;
    conversation_id?: number | null;
    id?: number;
  }) => {
    if (!target.channel_id && !target.conversation_id) return;
    setTab('messages');
    setLoadingThread(true);
    setHighlightThreadMsgId(target.id || null);
    try {
      const qs = new URLSearchParams();
      if (target.channel_id) qs.set('channelId', String(target.channel_id));
      if (target.conversation_id) qs.set('conversationId', String(target.conversation_id));
      if (target.id) qs.set('aroundMessageId', String(target.id));
      qs.set('limit', '70');
      const data = await api<ThreadContextData>(`/moderation/thread?${qs.toString()}`);
      setActiveThread(data);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Could not load conversation thread.' });
    } finally {
      setLoadingThread(false);
    }
  };

  useEffect(() => {
    loadOverview();
    loadUsers();
    loadPlatformMessages({ reset: true });
    loadPlatformConversations('');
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
      await loadReports();
      await loadOverview();
      await loadLogs();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const quickReportEnforcement = async (
    report: Report,
    type: 'suspension' | 'ban',
    durationMinutes: number | null
  ) => {
    if (!report.target_user_id) return;
    setFeedback(null);
    setBusyAction(true);
    try {
      await api('/moderation/enforce', {
        method: 'POST',
        body: JSON.stringify({
          userId: report.target_user_id,
          type,
          reason: `Report #${report.id} (${report.category}): ${report.description.slice(0, 120)}`,
          durationMinutes,
          reportId: report.id,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `${type === 'ban' ? 'Banned' : 'Suspended'} @${report.target_username || report.target_user_id}.`,
      });
      await Promise.all([loadReports(), loadUsers(userQuery), loadOverview(), loadLogs()]);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setBusyAction(false);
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
      await loadReports();
      await loadOverview();
      await loadLogs();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const deleteMessageById = async (messageId: number, reportIdToRefresh?: number) => {
    setFeedback(null);
    try {
      await api(`/moderation/messages/${messageId}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: `Deleted message #${messageId}.` });
      const nowIso = new Date().toISOString();
      setUserMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, deleted_at: nowIso } : m)));
      setPlatformMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, deleted_at: nowIso } : m)));
      setActiveThread((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) => (m.id === messageId ? { ...m, deleted_at: nowIso } : m)),
            }
          : null
      );
      if (reportIdToRefresh) {
        await fetchReportContext(reportIdToRefresh, true);
      }
      await loadReports();
      await loadLogs();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const deleteAccountById = async (userId: number, usernameLabel: string, reasonText: string) => {
    setFeedback(null);
    setBusyAction(true);
    try {
      await api(`/moderation/users/${userId}`, {
        method: 'DELETE',
        body: JSON.stringify({
          reason: reasonText.trim() || 'Account permanently deleted by platform moderation',
        }),
      });
      setFeedback({ type: 'ok', text: `Account @${usernameLabel} has been permanently deleted.` });
      setConfirmDeleteAccount(false);
      setConfirmDeleteReportUserId(null);
      setDeleteReason('');
      if (selectedUser?.id === userId) {
        setSelectedUser(null);
        setUserHistory(null);
        setUserMessages([]);
      }
      await Promise.all([loadUsers(userQuery), loadReports(), loadOverview(), loadLogs()]);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setBusyAction(false);
    }
  };

  const fetchReportContext = async (reportId: number, force = false) => {
    if (!force && reportContexts[reportId]) return;
    setLoadingReportContext((prev) => ({ ...prev, [reportId]: true }));
    try {
      const data = await api<ReportContextData>(`/moderation/reports/${reportId}/context`);
      setReportContexts((prev) => ({ ...prev, [reportId]: data }));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Could not load report message context.' });
    } finally {
      setLoadingReportContext((prev) => ({ ...prev, [reportId]: false }));
    }
  };

  const toggleReportContext = async (reportId: number) => {
    const nextOpen = !expandedReportIds[reportId];
    setExpandedReportIds((prev) => ({ ...prev, [reportId]: nextOpen }));
    if (nextOpen) {
      await fetchReportContext(reportId);
    }
  };

  const inspectUserFromReport = async (targetUserId: number) => {
    setTab('users');
    const found = users.find((u) => u.id === targetUserId);
    if (found) {
      await selectUserForInspection(found);
    } else {
      const fresh = await loadUsers('');
      const match = fresh.find((u) => u.id === targetUserId);
      if (match) await selectUserForInspection(match);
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

  const renderMessageSnippet = (
    m: InspectableMessage,
    opts?: { highlight?: boolean; reportId?: number; hideThreadButton?: boolean }
  ) => {
    const atts = parseAttachments(m.attachments_json);
    const participants = m.conversation_participants || [];
    const participantLabel =
      participants.length > 0 ? participants.map((p) => `@${p.username}`).join(' ↔ ') : null;
    const location = m.channel_name
      ? `${m.community_name ? `${m.community_name} · ` : ''}#${m.channel_name}`
      : m.conversation_id
      ? m.conversation_type === 'group'
        ? `Group${m.conversation_name ? ` (${m.conversation_name})` : ''}${participantLabel ? ` · ${participantLabel}` : ''}`
        : `DM${participantLabel ? ` (${participantLabel})` : ''}`
      : null;

    return (
      <div
        key={m.id}
        className={`rounded-lg border p-2.5 text-xs ${
          opts?.highlight
            ? 'border-amber-500/50 bg-amber-500/10'
            : 'border-white/5 bg-[#090B10]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => inspectUserFromReport(m.author_id)}
              className="font-semibold text-white hover:text-blue-300 hover:underline"
              title="Inspect author account"
            >
              @{m.author_username}
            </button>
            {location && <span className="text-[11px] text-blue-300">in {location}</span>}
            {m.deleted_at && (
              <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-medium text-red-300">
                Deleted
              </span>
            )}
            {opts?.highlight && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                Highlighted
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-slate-500">
              {formatLocalizedDateTime(m.created_at, currentUser.timezone, currentUser.locale)}
            </span>
            {!opts?.hideThreadButton && (m.channel_id || m.conversation_id) && (
              <button
                type="button"
                onClick={() => openThreadForMessage(m)}
                className="inline-flex items-center gap-1 rounded border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[11px] text-blue-300 hover:bg-blue-500/20"
              >
                <Eye className="w-3 h-3" /> Conversation
              </button>
            )}
            {!m.deleted_at && hasPerm('can_delete_messages') && (
              <button
                type="button"
                onClick={() => deleteMessageById(m.id, opts?.reportId)}
                className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20"
              >
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            )}
          </div>
        </div>
        {m.content && <p className="mt-1.5 whitespace-pre-wrap break-words text-slate-200">{m.content}</p>}
        {m.gif_url && (
          <img
            src={m.gif_url}
            alt="Message GIF"
            referrerPolicy="no-referrer"
            className="mt-2 max-h-36 rounded-lg border border-white/10 object-contain"
          />
        )}
        {atts.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {atts.map((att, idx) =>
              att.mime?.startsWith('image/') ? (
                <a key={idx} href={att.url} target="_blank" rel="noreferrer" className="block">
                  <img
                    src={att.url}
                    alt={att.name || 'Attachment'}
                    className="max-h-32 rounded border border-white/10 object-cover"
                  />
                </a>
              ) : (
                <a
                  key={idx}
                  href={att.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border border-white/10 bg-[#10131C] px-2 py-1 text-[11px] text-blue-300 hover:underline"
                >
                  {att.name || 'Attachment'}
                </a>
              )
            )}
          </div>
        )}
      </div>
    );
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
              { id: 'messages', label: 'Messages', show: canInspectMessages },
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
                  Select an account on the left to review history, inspect messages, apply enforcement, or delete an account.
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#10131C] p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                    <div className="flex items-center gap-3">
                      <RelayAvatar user={selectedUser} size="md" />
                      <div>
                        <h3 className="font-display text-base font-bold text-white">{selectedUser.profile.display_name}</h3>
                        <p className="text-xs text-slate-400">
                          @{selectedUser.username} · Role: <strong className="text-slate-200">{selectedUser.role}</strong> · Status:{' '}
                          <strong className="text-white">{selectedUser.account_status}</strong>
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

                  {selectedUser.role !== 'owner' && selectedUser.id !== currentUser.id && canIssueAnyEnforcement && (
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

                  {/* Permanent Account Deletion */}
                  {canDeleteTargetAccount(selectedUser.role, selectedUser.id) && (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h4 className="text-xs font-semibold text-red-300 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" /> Delete Account Permanently
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Removes @{selectedUser.username}, active sessions, profile data, and messages from Relay.
                          </p>
                        </div>
                        {!confirmDeleteAccount && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAccount(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/20 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-600/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete Account
                          </button>
                        )}
                      </div>

                      {confirmDeleteAccount && (
                        <div className="space-y-2.5 border-t border-red-500/20 pt-3">
                          <input
                            type="text"
                            value={deleteReason}
                            onChange={(e) => setDeleteReason(e.target.value)}
                            placeholder="Reason for permanent deletion (logged in audit trail)..."
                            className="w-full rounded-lg border border-red-500/30 bg-[#090B10] px-3 py-2 text-xs text-white"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => deleteAccountById(selectedUser.id, selectedUser.username, deleteReason)}
                              className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                            >
                              {busyAction ? 'Deleting...' : `Confirm Permanent Delete (@${selectedUser.username})`}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteAccount(false);
                                setDeleteReason('');
                              }}
                              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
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

                  {/* Recent User Messages */}
                  {canInspectMessages && (
                    <div className="border-b border-white/10 pb-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-blue-400" /> Recent Messages Sent by @{selectedUser.username}
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            const target = { id: selectedUser.id, username: selectedUser.username };
                            setMsgFilterUser(target);
                            setMsgViewMode('stream');
                            setMsgScope('all');
                            setTab('messages');
                            loadPlatformMessages({ reset: true, scope: 'all', userId: target.id });
                          }}
                          className="text-[11px] text-blue-400 hover:underline"
                        >
                          Open in Messages Inspector →
                        </button>
                      </div>
                      {loadingUserMessages ? (
                        <p className="text-xs text-slate-500">Loading messages...</p>
                      ) : userMessages.length === 0 ? (
                        <p className="text-xs text-slate-500">No messages sent by this account.</p>
                      ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                          {userMessages.map((m) => renderMessageSnippet(m))}
                        </div>
                      )}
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

        {tab === 'messages' && canInspectMessages && (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-blue-400" /> Platform Message Inspector
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Browse messages from users across community channels, direct messages, and group chats.
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-[#090B10] p-1 border border-white/5">
                  <button
                    type="button"
                    onClick={() => {
                      setMsgViewMode('stream');
                      loadPlatformMessages({ reset: true });
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      msgViewMode === 'stream' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All Messages
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMsgViewMode('conversations');
                      loadPlatformConversations();
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      msgViewMode === 'conversations' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    DM & Group Threads ({platformConversations.length})
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (msgViewMode === 'stream') {
                      loadPlatformMessages({ reset: true });
                    } else {
                      loadPlatformConversations();
                    }
                  }}
                  className="flex flex-1 min-w-[240px] items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={msgQuery}
                      onChange={(e) => setMsgQuery(e.target.value)}
                      placeholder={
                        msgViewMode === 'stream'
                          ? 'Search message content or @username...'
                          : 'Filter conversations by participant @username...'
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-8 pr-3 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Search
                  </button>
                </form>

                {msgViewMode === 'stream' && (
                  <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#090B10] p-1">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'channels', label: 'Channels' },
                        { id: 'dms', label: 'DMs & Groups' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setMsgScope(s.id);
                          loadPlatformMessages({ reset: true, scope: s.id });
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                          msgScope === s.id ? 'bg-white/15 text-white font-medium' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}

                {msgFilterUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setMsgFilterUser(null);
                      loadPlatformMessages({ reset: true, userId: null });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-xs text-blue-300 hover:bg-blue-500/20"
                  >
                    User: @{msgFilterUser.username} ×
                  </button>
                )}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${activeThread || loadingThread ? 'lg:grid-cols-12' : ''} gap-5`}>
              <div className={activeThread || loadingThread ? 'lg:col-span-6 space-y-2.5' : 'space-y-2.5'}>
                {msgViewMode === 'stream' ? (
                  <div className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Messages ({platformMessages.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => loadPlatformMessages({ reset: true })}
                        className="text-[11px] text-blue-400 hover:underline"
                      >
                        Refresh
                      </button>
                    </div>
                    {loadingPlatformMessages && platformMessages.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">Loading messages...</p>
                    ) : platformMessages.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">No messages matched your filter.</p>
                    ) : (
                      <div className="space-y-2 max-h-[64vh] overflow-y-auto pr-1">
                        {platformMessages.map((m) => renderMessageSnippet(m))}
                        {hasMorePlatformMessages && (
                          <button
                            type="button"
                            disabled={loadingPlatformMessages}
                            onClick={() =>
                              loadPlatformMessages({
                                reset: false,
                                beforeId: platformMessages[platformMessages.length - 1]?.id,
                              })
                            }
                            className="w-full rounded-lg border border-white/10 bg-[#090B10] py-2 text-xs text-slate-300 hover:text-white"
                          >
                            {loadingPlatformMessages ? 'Loading...' : 'Load Older Messages'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Direct & Group Conversations ({platformConversations.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => loadPlatformConversations()}
                        className="text-[11px] text-blue-400 hover:underline"
                      >
                        Refresh
                      </button>
                    </div>
                    {loadingConversations ? (
                      <p className="py-6 text-center text-xs text-slate-400">Loading conversations...</p>
                    ) : platformConversations.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">No direct or group conversations found.</p>
                    ) : (
                      <div className="divide-y divide-white/5 max-h-[64vh] overflow-y-auto">
                        {platformConversations.map((c) => {
                          const label =
                            c.type === 'group' && c.name
                              ? c.name
                              : c.participants.map((p) => `@${p.username}`).join(' ↔ ') || `Conversation #${c.id}`;
                          const isSelected = activeThread?.thread.conversationId === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => openThreadForMessage({ conversation_id: c.id })}
                              className={`w-full text-left px-3 py-3 transition-colors hover:bg-white/5 rounded-lg ${
                                isSelected ? 'bg-blue-600/15' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white truncate">{label}</span>
                                <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 shrink-0">
                                  {c.message_count} msg{c.message_count === 1 ? '' : 's'}
                                </span>
                              </div>
                              {c.participants.length > 0 && (
                                <div className="text-[11px] text-blue-300 mt-0.5 truncate">
                                  {c.participants.map((p) => `@${p.username}`).join(', ')}
                                </div>
                              )}
                              {c.last_message && (
                                <p className="text-[11px] text-slate-400 mt-1 truncate">
                                  <span className="text-slate-300">@{c.last_message.author_username}:</span>{' '}
                                  {c.last_message.deleted_at
                                    ? '[Deleted message]'
                                    : c.last_message.content || '[Media / Attachment]'}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {(activeThread || loadingThread) && (
                <div className="lg:col-span-6 rounded-xl border border-blue-500/20 bg-[#10131C] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div className="min-w-0">
                      <h4 className="text-xs font-semibold text-white truncate">
                        {loadingThread
                          ? 'Loading conversation...'
                          : activeThread?.thread.type === 'channel'
                          ? `${activeThread.thread.communityName ? `${activeThread.thread.communityName} · ` : ''}#${activeThread.thread.channelName}`
                          : activeThread?.thread.conversationType === 'group'
                          ? `Group Chat${activeThread.thread.conversationName ? `: ${activeThread.thread.conversationName}` : ''}`
                          : 'Direct Message Thread'}
                      </h4>
                      {activeThread?.thread.participants && activeThread.thread.participants.length > 0 && (
                        <p className="text-[11px] text-blue-300 truncate mt-0.5">
                          Participants: {activeThread.thread.participants.map((p) => `@${p.username}`).join(', ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveThread(null);
                        setHighlightThreadMsgId(null);
                      }}
                      className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white shrink-0"
                    >
                      Close
                    </button>
                  </div>

                  {loadingThread ? (
                    <p className="py-8 text-center text-xs text-slate-400">Loading thread messages...</p>
                  ) : !activeThread || activeThread.messages.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">No messages in this conversation yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                      {activeThread.messages.map((m) =>
                        renderMessageSnippet(m, {
                          highlight: highlightThreadMsgId === m.id,
                          hideThreadButton: true,
                        })
                      )}
                    </div>
                  )}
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
              reports.map((r) => {
                const msgAtts = parseAttachments(r.message_attachments_json);
                const hasReportedMessage = Boolean(
                  r.target_message_id || r.message_excerpt || r.message_gif_url || msgAtts.length > 0
                );
                const isExpanded = Boolean(expandedReportIds[r.id]);
                const ctx = reportContexts[r.id];
                const isLoadingCtx = Boolean(loadingReportContext[r.id]);

                return (
                  <div key={r.id} className="rounded-xl border border-white/10 bg-[#10131C] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileWarning className="w-4 h-4 text-amber-400" />
                        <span className="font-semibold text-white">Report #{r.id} · {r.category}</span>
                        <span className="rounded border border-white/10 bg-[#090B10] px-2 py-0.5 text-[11px] capitalize text-slate-300">
                          {r.status}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatLocalizedDateTime(r.created_at, currentUser.timezone, currentUser.locale)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                      <span>
                        Reporter: <strong>@{r.reporter_username}</strong>
                      </span>
                      {r.target_username && (
                        <span>
                          Reported Account: <strong>@{r.target_username}</strong>
                          {r.target_account_status && (
                            <span className="ml-1.5 rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                              {r.target_account_status}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    {hasReportedMessage && (
                      <div className="rounded-lg bg-[#090B10] border border-amber-500/20 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span className="font-semibold text-amber-300">Reported Message</span>
                            {r.message_channel_name ? (
                              <span>
                                in {r.message_community_name ? `${r.message_community_name} · ` : ''}#{r.message_channel_name}
                              </span>
                            ) : r.message_conversation_id ? (
                              <span>in Direct / Group Message</span>
                            ) : null}
                            {r.message_created_at && (
                              <span className="font-mono">
                                · {formatLocalizedDateTime(r.message_created_at, currentUser.timezone, currentUser.locale)}
                              </span>
                            )}
                            {r.message_deleted_at && (
                              <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-medium text-red-300">
                                Deleted
                              </span>
                            )}
                          </div>
                          {r.target_message_id && !r.message_deleted_at && hasPerm('can_delete_messages') && (
                            <button
                              type="button"
                              onClick={() => deleteMessageById(r.target_message_id!, r.id)}
                              className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20"
                            >
                              <Trash2 className="w-3 h-3" /> Delete Message
                            </button>
                          )}
                        </div>
                        {r.message_excerpt && (
                          <p className="whitespace-pre-wrap break-words text-slate-100">{r.message_excerpt}</p>
                        )}
                        {r.message_gif_url && (
                          <img
                            src={r.message_gif_url}
                            alt="Reported GIF"
                            referrerPolicy="no-referrer"
                            className="max-h-40 rounded-lg border border-white/10 object-contain"
                          />
                        )}
                        {msgAtts.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msgAtts.map((att, idx) =>
                              att.mime?.startsWith('image/') ? (
                                <a key={idx} href={att.url} target="_blank" rel="noreferrer">
                                  <img
                                    src={att.url}
                                    alt={att.name || 'Attachment'}
                                    className="max-h-36 rounded border border-white/10 object-cover"
                                  />
                                </a>
                              ) : (
                                <a
                                  key={idx}
                                  href={att.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded border border-white/10 bg-[#10131C] px-2 py-1 text-[11px] text-blue-300 hover:underline"
                                >
                                  {att.name || 'Attachment'}
                                </a>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-slate-200">{r.description}</p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => toggleReportContext(r.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs text-blue-300 hover:bg-blue-500/20"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isExpanded ? 'Hide Messages & Context' : 'View Reported Messages & Context'}
                      </button>

                      {r.target_user_id && (
                        <button
                          type="button"
                          onClick={() => inspectUserFromReport(r.target_user_id!)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10"
                        >
                          <UserCheck className="w-3.5 h-3.5" /> Inspect User
                        </button>
                      )}

                      {r.target_user_id &&
                        r.target_role !== 'owner' &&
                        r.target_user_id !== currentUser.id && (
                          <>
                            {hasPerm('can_suspend_accounts') && r.target_account_status !== 'suspended' && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => quickReportEnforcement(r, 'suspension', 1440)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300 hover:bg-amber-500/20"
                              >
                                <Clock className="w-3.5 h-3.5" /> Suspend (24h)
                              </button>
                            )}
                            {hasPerm('can_ban_users') && r.target_account_status !== 'banned' && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => quickReportEnforcement(r, 'ban', null)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                              >
                                <Ban className="w-3.5 h-3.5" /> Ban Account
                              </button>
                            )}
                            {canDeleteTargetAccount(r.target_role, r.target_user_id) &&
                              (confirmDeleteReportUserId === r.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() =>
                                      deleteAccountById(
                                        r.target_user_id!,
                                        r.target_username || String(r.target_user_id),
                                        `Deleted via Report #${r.id} (${r.category})`
                                      )
                                    }
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
                                  >
                                    Confirm Delete @{r.target_username}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReportUserId(null)}
                                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteReportUserId(r.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete Account
                                </button>
                              ))}
                          </>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2.5">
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

                    {isExpanded && (
                      <div className="mt-2 space-y-4 rounded-xl border border-white/10 bg-[#0B0D14] p-4">
                        {isLoadingCtx ? (
                          <p className="text-xs text-slate-400">Loading reported messages & surrounding conversation...</p>
                        ) : !ctx ? (
                          <p className="text-xs text-slate-400">Unable to load context.</p>
                        ) : (
                          <>
                            {ctx.surroundingMessages.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-semibold text-white">
                                  Conversation Context Around Reported Message
                                </h4>
                                <div className="space-y-1.5">
                                  {ctx.surroundingMessages.map((m) =>
                                    renderMessageSnippet(m, {
                                      highlight: m.id === r.target_message_id,
                                      reportId: r.id,
                                    })
                                  )}
                                </div>
                              </div>
                            )}

                            <div className="space-y-2">
                              <h4 className="text-xs font-semibold text-white">
                                Recent Messages by {r.target_username ? `@${r.target_username}` : 'Reported User'}
                              </h4>
                              {ctx.targetUserMessages.length === 0 ? (
                                <p className="text-xs text-slate-500">
                                  No messages found for this account.
                                </p>
                              ) : (
                                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                                  {ctx.targetUserMessages.map((m) =>
                                    renderMessageSnippet(m, {
                                      highlight: m.id === r.target_message_id,
                                      reportId: r.id,
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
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
