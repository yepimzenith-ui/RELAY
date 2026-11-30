import React, { useState } from 'react';
import {
  Ban,
  Check,
  Compass,
  Globe,
  MessageSquare,
  Phone,
  Plus,
  Search,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocalizedDateTime, parseUtcDate } from '../lib/time';
import { applyViewerUserOverride, BadgeStrip, RelayAvatar } from './AvatarAndBadge';
import type { AuthUser, Community, FriendRequest, PublicUser } from '../types';

export function FriendsView({
  currentUser,
  friends,
  requests,
  blocked,
  onRefreshSocial,
  onStartDm,
  onStartVoiceCall,
  onOpenProfile,
  onCreatedGroup,
  onToggleBlock,
}: {
  currentUser: AuthUser;
  friends: PublicUser[];
  requests: FriendRequest[];
  blocked: PublicUser[];
  onRefreshSocial: () => Promise<void>;
  onStartDm: (userId: number) => Promise<void> | void;
  onStartVoiceCall: (user: PublicUser) => void;
  onOpenProfile: (userId: number) => void;
  onCreatedGroup: (convId: number) => void;
  onToggleBlock?: (userId: number, block: boolean) => Promise<void> | void;
}) {
  const [tab, setTab] = useState<'online' | 'recent' | 'offline' | 'all' | 'pending' | 'blocked' | 'add'>('online');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);
  const [directUsername, setDirectUsername] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState<number[]>([]);

  const isOnlineFriend = (f: PublicUser) => Boolean(f.is_online && f.status_presence !== 'offline');
  const isRecentlyActiveFriend = (f: PublicUser) => {
    if (isOnlineFriend(f)) return true;
    const ms = Date.now() - parseUtcDate(f.last_active_at).getTime();
    return Number.isFinite(ms) && ms >= 0 && ms <= 30 * 60 * 1000;
  };

  const onlineFriends = friends.filter(isOnlineFriend);
  const recentFriends = friends.filter(isRecentlyActiveFriend);
  const offlineFriends = friends.filter((f) => !isOnlineFriend(f));
  const displayedFriends =
    tab === 'online'
      ? onlineFriends
      : tab === 'recent'
      ? recentFriends
      : tab === 'offline'
      ? offlineFriends
      : friends;

  const handleSearchUsers = async (q: string) => {
    setSearchTerm(q);
    try {
      const res = await api<{ users: PublicUser[] }>(`/users/search?q=${encodeURIComponent(q)}`);
      setSearchResults(res.users);
    } catch {}
  };

  const sendFriendRequest = async (payload: { username?: string; userId?: number }) => {
    setFeedback(null);
    try {
      const res = await api<{ status: string }>('/friends/request', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setFeedback({
        type: 'ok',
        text: res.status === 'accepted' ? 'Friend request accepted!' : 'Friend request sent.',
      });
      setDirectUsername('');
      await onRefreshSocial();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  const respondRequest = async (id: number, action: 'accept' | 'decline') => {
    try {
      await api(`/friends/requests/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefreshSocial();
    } catch {}
  };

  const toggleBlockUser = async (userId: number, block: boolean, username?: string) => {
    setFeedback(null);
    try {
      if (onToggleBlock) {
        await onToggleBlock(userId, block);
      } else {
        await api(`/users/${userId}/block`, { method: block ? 'POST' : 'DELETE' });
        await onRefreshSocial();
      }
      setFeedback({
        type: 'ok',
        text: block
          ? `Blocked ${username ? `@${username}` : 'user'}. Hidden on your side.`
          : `Unblocked ${username ? `@${username}` : 'user'}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Could not update block status.' });
    }
  };

  const createGroupChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || groupMembers.length === 0) return;
    try {
      const res = await api<{ conversationId: number }>('/conversations/group', {
        method: 'POST',
        body: JSON.stringify({ name: groupName.trim(), memberIds: groupMembers }),
      });
      setShowGroupModal(false);
      setGroupName('');
      setGroupMembers([]);
      onCreatedGroup(res.conversationId);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    }
  };

  return (
    <div className="flex flex-1 flex-col bg-[#0C0E15] min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-3.5 bg-[#10131C]">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-white font-display font-semibold text-sm">
            <Users className="w-4 h-4 text-blue-400" />
            <span>Friends</span>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#090B10] p-1 border border-white/5">
            {(['online', 'recent', 'offline', 'all', 'pending', 'blocked', 'add'] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTab(t);
                  if (t === 'add' && searchResults.length === 0) handleSearchUsers('');
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === t
                    ? t === 'add'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t === 'add'
                  ? 'Add Friend'
                  : t === 'recent'
                  ? 'Recently Active'
                  : t.charAt(0).toUpperCase() + t.slice(1)}
                {t === 'pending' && requests.length > 0 ? ` (${requests.length})` : ''}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={() => setShowGroupModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap shrink-0"
        >
          <Users className="w-3.5 h-3.5 text-blue-400" />
          New Group Chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 max-w-4xl w-full mx-auto">
        {feedback && (
          <div
            className={`mb-4 rounded-lg border px-4 py-2.5 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {tab === 'add' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-white/10 bg-[#10131C] p-5">
              <h3 className="font-display text-sm font-semibold text-white">Add Friend by Username</h3>
              <p className="mt-1 text-xs text-slate-400">
                Connect directly with friends or family anywhere in the world by entering their exact username.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (directUsername.trim()) sendFriendRequest({ username: directUsername.trim() });
                }}
                className="mt-3 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={directUsername}
                  onChange={(e) => setDirectUsername(e.target.value)}
                  placeholder="Enter username (e.g. alex_rivera)"
                  className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  Send Request
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#10131C] p-5">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h3 className="font-display text-sm font-semibold text-white">Discover People on Relay</h3>
                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => handleSearchUsers(e.target.value)}
                    placeholder="Filter users..."
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="divide-y divide-white/5">
                {searchResults.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">No matching users found yet.</p>
                ) : (
                  searchResults.map((u) => {
                    const already = friends.some((f) => f.id === u.id);
                    const isUserBlocked = blocked.some((b) => b.id === u.id);
                    return (
                      <div key={u.id} className="flex items-center justify-between gap-4 py-3">
                        <button onClick={() => onOpenProfile(u.id)} className="flex items-center gap-3 text-left min-w-0">
                          <RelayAvatar user={u} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-medium text-white truncate">{u.profile.display_name}</span>
                              <BadgeStrip badges={u.badges} max={3} />
                            </div>
                            <div className="text-xs text-slate-400">
                              @{u.username}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={async () => {
                              setFeedback(null);
                              try {
                                await onStartDm(u.id);
                              } catch (err: any) {
                                setFeedback({ type: 'err', text: err?.message || 'Cannot start direct message.' });
                              }
                            }}
                            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                          >
                            Message
                          </button>
                          {already ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 px-2">
                              <UserCheck className="w-3.5 h-3.5" /> Friends
                            </span>
                          ) : isUserBlocked ? (
                            <button
                              type="button"
                              onClick={() => toggleBlockUser(u.id, false, u.username)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/25"
                            >
                              <Ban className="w-3.5 h-3.5" /> Unblock
                            </button>
                          ) : (
                            <button
                              onClick={() => sendFriendRequest({ userId: u.id })}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-500"
                            >
                              <UserPlus className="w-3.5 h-3.5" /> Add
                            </button>
                          )}
                          {!isUserBlocked && (
                            <button
                              type="button"
                              onClick={() => toggleBlockUser(u.id, true, u.username)}
                              title={`Block @${u.username}`}
                              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-400 hover:border-amber-500/40 hover:text-amber-300 transition-colors"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {(tab === 'online' || tab === 'recent' || tab === 'offline' || tab === 'all') && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-medium text-slate-400">
                {tab === 'online'
                  ? `Online Friends — ${onlineFriends.length}`
                  : tab === 'recent'
                  ? `Recently Active — ${recentFriends.length}`
                  : tab === 'offline'
                  ? `Offline Friends — ${offlineFriends.length}`
                  : `All Friends — ${friends.length}`}
              </p>
              <span className="text-[11px] text-slate-500">Click row to open chat · Tap avatar for profile</span>
            </div>
            {displayedFriends.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#10131C] p-8 text-center">
                <p className="text-sm text-slate-300">
                  {tab === 'online'
                    ? 'No friends are currently online.'
                    : tab === 'recent'
                    ? 'No friends have been active in the last 30 minutes.'
                    : tab === 'offline'
                    ? 'All of your friends are currently online.'
                    : 'You have not added any friends yet.'}
                </p>
                <button
                  onClick={() => { setTab('add'); handleSearchUsers(''); }}
                  className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Find Friends
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#10131C] px-2">
                {displayedFriends.map((f) => {
                  const vo = currentUser.profile.theme_config?.viewerOverrides?.[String(f.id)];
                  const displayFriend = applyViewerUserOverride(
                    f,
                    vo,
                    false,
                    currentUser.profile.theme_config?.blockSettings
                  );
                  const onlineNow = isOnlineFriend(f);
                  const lastSeen = formatLocalizedDateTime(f.last_active_at, currentUser.timezone, currentUser.locale, {
                    locale: currentUser.locale,
                    dateFormat: currentUser.profile.date_format,
                    timeFormat: currentUser.profile.time_format,
                  });
                  const openChat = async () => {
                    setFeedback(null);
                    try {
                      await onStartDm(f.id);
                    } catch (err: any) {
                      setFeedback({ type: 'err', text: err?.message || 'Cannot start direct message.' });
                    }
                  };
                  return (
                    <div
                      key={f.id}
                      role="button"
                      tabIndex={0}
                      onClick={openChat}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openChat();
                        }
                      }}
                      className="flex items-center justify-between gap-4 rounded-lg px-2 py-3.5 cursor-pointer hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-center gap-3 text-left min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProfile(f.id);
                          }}
                          title={`View @${f.username}'s profile`}
                          className="rounded-full ring-2 ring-transparent hover:ring-blue-500/60 transition-all shrink-0"
                        >
                          <RelayAvatar user={displayFriend} size="md" />
                        </button>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-white truncate">
                              {displayFriend.profile.display_name}
                            </span>
                            <BadgeStrip badges={displayFriend.badges} max={3} />
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span>@{f.username}</span>
                            <span aria-hidden="true">·</span>
                            <span>{onlineNow ? 'Online' : `Last active ${lastSeen}`}</span>
                            {displayFriend.profile.custom_status && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[200px]">{displayFriend.profile.custom_status}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenProfile(f.id);
                        }}
                        title="View Profile"
                        className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-200 hover:bg-white/15 transition-colors"
                      >
                        <User className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openChat();
                        }}
                        title="Open Chat"
                        className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-200 hover:bg-blue-600 hover:border-blue-600 transition-colors"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartVoiceCall(f);
                        }}
                        title="Start Voice Call"
                        className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-200 hover:bg-emerald-600 hover:border-emerald-600 transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleBlockUser(f.id, true, f.username);
                        }}
                        title={`Block @${f.username}`}
                        className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:border-amber-500/40 hover:bg-amber-500/15 hover:text-amber-200 transition-colors"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'pending' && (
          <div className="space-y-3">
            <p className="text-xs font-medium text-slate-400">Pending Friend Requests — {requests.length}</p>
            {requests.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#10131C] p-8 text-center text-xs text-slate-400">
                No pending friend requests.
              </div>
            ) : (
              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#10131C] px-4">
                {requests.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(r.other_user.id)}
                      className="flex items-center gap-3 text-left min-w-0 hover:opacity-90"
                    >
                      <RelayAvatar user={r.other_user} size="md" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{r.other_user.profile.display_name}</div>
                        <div className="text-xs text-slate-400">
                          {r.direction === 'incoming' ? 'Incoming friend request' : 'Outgoing friend request'} · @{r.other_user.username}
                        </div>
                      </div>
                    </button>
                    {r.direction === 'incoming' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => respondRequest(r.id, 'accept')}
                          className="rounded-lg bg-emerald-600 p-2 text-white hover:bg-emerald-500"
                          title="Accept"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => respondRequest(r.id, 'decline')}
                          className="rounded-lg bg-white/5 p-2 text-slate-300 hover:bg-red-500/20 hover:text-red-300"
                          title="Decline"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'blocked' && (
          <div className="space-y-3">
            <p className="text-xs font-medium text-slate-400">Blocked Accounts — {blocked.length}</p>
            {blocked.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#10131C] p-8 text-center text-xs text-slate-400">
                You have not blocked any accounts.
              </div>
            ) : (
              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#10131C] px-4">
                {blocked.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-4 py-3">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(b.id)}
                      className="flex items-center gap-3 text-left min-w-0 hover:opacity-90"
                    >
                      <RelayAvatar user={b} size="sm" showPresence={false} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{b.profile.display_name}</div>
                        <div className="text-xs text-slate-500">@{b.username} · View block settings</div>
                      </div>
                    </button>
                    <button
                      onClick={() => toggleBlockUser(b.id, false, b.username)}
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 shrink-0"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Group Chat Modal */}
      {showGroupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowGroupModal(false)}>
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#10131C] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-white">Create Group Chat</h3>
              <button onClick={() => setShowGroupModal(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={createGroupChat} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Weekend Project Sync"
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Select Friends</label>
                {friends.length === 0 ? (
                  <p className="text-xs text-slate-500">Add friends first to invite them into a group chat.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {friends.map((f) => {
                      const checked = groupMembers.includes(f.id);
                      return (
                        <label
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs cursor-pointer"
                        >
                          <span className="text-white">{f.profile.display_name} (@{f.username})</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setGroupMembers((prev) =>
                                checked ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                              )
                            }
                            className="accent-blue-500"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={groupMembers.length === 0}
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                Create Group Chat
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function DiscoverView({
  communities,
  onJoinCommunity,
  onOpenCommunity,
  onJoinByCode,
  onCreateServer,
}: {
  communities: Community[];
  onJoinCommunity: (communityId: number) => Promise<void>;
  onOpenCommunity: (communityId: number) => void;
  onJoinByCode: (code: string) => Promise<void>;
  onCreateServer: () => void;
}) {
  const [query, setQuery] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const filtered = communities.filter(
    (c) =>
      c.name.toLowerCase().includes(query.toLowerCase()) ||
      c.description.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="flex flex-1 flex-col bg-[#0C0E15] min-h-0 overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto w-full space-y-6">
        <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#10131C] p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-400">
                <Compass className="w-4 h-4" />
                <span>Community Discovery</span>
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white">Explore Global Communities</h2>
              <p className="mt-1 text-sm text-slate-400 max-w-xl">
                Join public communities across topics and timezones, enter an invite code, or create your own server.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onCreateServer}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-600/15 px-3.5 py-2 text-xs font-medium text-blue-200 hover:bg-blue-600/25 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Create Server
              </button>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setErr(null);
                  if (!inviteCode.trim()) return;
                  try {
                    await onJoinByCode(inviteCode.trim());
                    setInviteCode('');
                  } catch (e: any) {
                    setErr(e.message);
                  }
                }}
                className="flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Invite code (e.g. relay-commons)"
                  className="rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  Join Code
                </button>
              </form>
            </div>
          </div>
          {err && <p className="mt-3 text-xs text-red-400">{err}</p>}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search communities by name or topic..."
            className="w-full rounded-xl border border-white/10 bg-[#10131C] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => (
            <div key={c.id} className="overflow-hidden rounded-xl border border-white/10 bg-[#10131C] flex flex-col">
              <div className="h-28 w-full bg-slate-900 relative overflow-hidden">
                {c.banner_url ? (
                  <img src={c.banner_url} alt={c.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-gradient-to-r from-blue-900/40 to-slate-900" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#10131C] via-transparent to-transparent" />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg border border-white/10 bg-[#090B10] flex items-center justify-center font-display font-bold text-white overflow-hidden shrink-0">
                      {c.icon_url ? (
                        <img src={c.icon_url} alt={c.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      ) : (
                        c.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-white truncate">{c.name}</h3>
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Globe className="w-3 h-3" />
                        <span className="tabular-nums">{c.member_count || 0} members</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">{c.invite_code}</span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-slate-300 leading-relaxed">{c.description}</p>
                </div>

                <div className="flex items-center justify-end">
                  {c.is_member ? (
                    <button
                      onClick={() => onOpenCommunity(c.id)}
                      className="rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10"
                    >
                      Open Community
                    </button>
                  ) : (
                    <button
                      onClick={() => onJoinCommunity(c.id)}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                    >
                      Join Community
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
