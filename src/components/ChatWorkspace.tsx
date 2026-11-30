import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  CheckCheck,
  Clock,
  Edit3,
  FileText,
  Flag,
  Hash,
  Image as ImageIcon,
  Megaphone,
  Paperclip,
  PanelRight,
  Phone,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Shield,
  Smile,
  Sticker,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, uploadFile } from '../lib/api';
import { formatLocalizedDateTime, formatLocalizedTime } from '../lib/time';
import { applyViewerUserOverride, BadgeStrip, BlockActionButton, ProfileCardSurface, RelayAvatar } from './AvatarAndBadge';
import { EmojiPicker, searchShortcodeEmojis } from './EmojiPicker';
import type {
  Attachment,
  AuthUser,
  Channel,
  Community,
  CommunityMember,
  Conversation,
  CustomAsset,
  Message,
  PublicUser,
} from '../types';

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '🚀', '😂', '🎉', '👀', '✅', '🌍', '⚡', '🎧', '🙌'];

const CURATED_GIFS = [
  { label: 'Relay Signal', text: '📡 SIGNAL BOOSTED' },
  { label: 'World Sync', text: '🌍 GLOBAL CONNECTION LIVE' },
  { label: 'Applause', text: '👏 WELL SAID' },
  { label: 'Ship It', text: '🚀 DEPLOYED & LIVE' },
];

const CHAT_BACKGROUNDS: Record<string, string> = {
  default: 'bg-[#0C0E15]',
  obsidian: 'bg-[#07090E]',
  cobalt: 'bg-gradient-to-b from-[#0A101D] to-[#080B12]',
  emerald: 'bg-gradient-to-b from-[#081412] to-[#080B10]',
  horizon: "bg-[#090B10] bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.10),transparent_60%)]",
};

interface SlashCommandDef {
  name: string;
  syntax: string;
  description: string;
  communityOnly?: boolean;
}

const SLASH_COMMANDS: SlashCommandDef[] = [
  { name: 'kick', syntax: '/kick @user [reason]', description: 'Remove a member from this community', communityOnly: true },
  { name: 'ban', syntax: '/ban @user [reason]', description: 'Ban a member from this community', communityOnly: true },
  { name: 'unban', syntax: '/unban username', description: 'Lift a community ban for a user', communityOnly: true },
  { name: 'timeout', syntax: '/timeout @user [minutes] [reason]', description: 'Temporarily mute a member (0 clears)', communityOnly: true },
  { name: 'warn', syntax: '/warn @user [reason]', description: 'Send a formal moderation warning', communityOnly: true },
  { name: 'purge', syntax: '/purge [count]', description: 'Delete recent messages in this channel (1-100)', communityOnly: true },
  { name: 'slowmode', syntax: '/slowmode [seconds]', description: 'Set channel slowmode delay (0 disables)', communityOnly: true },
  { name: 'userinfo', syntax: '/userinfo [@user]', description: 'Inspect member roles, badges, and join date' },
  { name: 'serverinfo', syntax: '/serverinfo', description: 'Inspect current community details & stats', communityOnly: true },
];

export function ChatWorkspace({
  currentUser,
  community,
  communityMembers = [],
  onCommunityUpdated,
  channel,
  conversation,
  messages,
  hasMoreMessages = false,
  loadingMore = false,
  onLoadMore,
  typingUsers,
  assets,
  onSendTyping,
  onMessagesChange,
  onOpenProfile,
  onStartVoiceCall,
  onReportMessage,
  canDeleteAnyMessage,
  blockedUserIds = [],
  onToggleBlock,
}: {
  currentUser: AuthUser;
  community?: Community | null;
  communityMembers?: CommunityMember[];
  onCommunityUpdated?: () => Promise<void>;
  channel?: Channel | null;
  conversation?: Conversation | null;
  messages: Message[];
  hasMoreMessages?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => Promise<void>;
  typingUsers: { user_id: number; display_name: string }[];
  assets: CustomAsset[];
  onSendTyping: (isTyping: boolean) => void;
  onMessagesChange: React.Dispatch<React.SetStateAction<Message[]>>;
  onOpenProfile: (userId: number) => void;
  onStartVoiceCall?: (user: PublicUser) => void;
  onReportMessage: (msg: Message) => void;
  canDeleteAnyMessage: boolean;
  blockedUserIds?: number[];
  onToggleBlock?: (userId: number, block: boolean) => Promise<void> | void;
}) {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slashNotice, setSlashNotice] = useState<string | null>(null);
  const [slowmodeRemaining, setSlowmodeRemaining] = useState(0);
  const [pendingSlashConfirm, setPendingSlashConfirm] = useState<{
    commandLabel: string;
    description: string;
    execute: () => Promise<void>;
  } | null>(null);
  const [ephemeralCard, setEphemeralCard] = useState<{
    title: string;
    subtitle?: string;
    rows: { label: string; value: string }[];
  } | null>(null);

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [customGifUrl, setCustomGifUrl] = useState('');
  const [gifQuery, setGifQuery] = useState('');
  const [gifItems, setGifItems] = useState<{ id: string; title: string; previewUrl: string; url: string }[]>([]);
  const [gifExternalConfigured, setGifExternalConfigured] = useState(false);
  const [gifLoading, setGifLoading] = useState(false);
  const [stickerQuery, setStickerQuery] = useState('');
  const [externalStickers, setExternalStickers] = useState<{ id: string; title: string; previewUrl: string; url: string }[]>([]);
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);
  const [showPinned, setShowPinned] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [reactTargetId, setReactTargetId] = useState<number | null>(null);
  const [revealedBlockedIds, setRevealedBlockedIds] = useState<Record<number, boolean>>({});
  const blockedIdSet = useMemo(() => new Set(blockedUserIds), [blockedUserIds]);
  const [panelUser, setPanelUser] = useState<PublicUser | null>(null);
  const [panelBusy, setPanelBusy] = useState(false);
  const [panelFeedback, setPanelFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gifUploadRef = useRef<HTMLInputElement>(null);
  const stickerUploadRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const prevRoomRef = useRef<string>('');
  const prevLastMsgIdRef = useRef<number | null>(null);

  const roomKey = channel ? `channel:${channel.id}` : conversation ? `conv:${conversation.id}` : '';
  const lastMsgId = messages.length > 0 ? messages[messages.length - 1].id : null;

  useEffect(() => {
    setPanelUser(null);
    setPanelFeedback(null);
    setPendingSlashConfirm(null);
    setEphemeralCard(null);
    setSlashNotice(null);
    setSlowmodeRemaining(0);
  }, [roomKey]);

  useEffect(() => {
    if (slowmodeRemaining <= 0) return;
    const t = window.setTimeout(() => {
      setSlowmodeRemaining((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [slowmodeRemaining]);

  useEffect(() => {
    const roomChanged = prevRoomRef.current !== roomKey;
    const appendedNewMsg = lastMsgId !== null && lastMsgId !== prevLastMsgIdRef.current;
    prevRoomRef.current = roomKey;
    prevLastMsgIdRef.current = lastMsgId;
    if (roomChanged || appendedNewMsg) {
      bottomRef.current?.scrollIntoView({ behavior: roomChanged ? 'auto' : 'smooth' });
    }
  }, [roomKey, lastMsgId]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onSendTyping(true);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onSendTyping(false);
    }, 2000);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadFile(files[0]);
      setAttachments((prev) => [...prev, uploaded]);
    } catch (err: any) {
      setError(err.message || 'File upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const resolveUserTarget = async (rawToken: string): Promise<{ id: number; username: string; display_name: string; member?: CommunityMember } | null> => {
    const clean = rawToken.trim().replace(/^@/, '').toLowerCase();
    if (!clean) return null;
    const memberMatch = communityMembers.find(
      (m) => m.user.username.toLowerCase() === clean || m.user.profile.display_name.toLowerCase() === clean
    ) || communityMembers.find((m) => m.user.username.toLowerCase().startsWith(clean));
    if (memberMatch) {
      return {
        id: memberMatch.user_id,
        username: memberMatch.user.username,
        display_name: memberMatch.user.profile.display_name,
        member: memberMatch,
      };
    }
    const convMatch = conversation?.participants.find(
      (p) => p.username.toLowerCase() === clean || p.profile.display_name.toLowerCase() === clean
    );
    if (convMatch) {
      return {
        id: convMatch.id,
        username: convMatch.username,
        display_name: convMatch.profile.display_name,
      };
    }
    try {
      const res = await api<{ users: PublicUser[] }>(`/users/search?q=${encodeURIComponent(clean)}`);
      const exact = res.users.find((u) => u.username.toLowerCase() === clean) || res.users[0];
      if (exact) {
        return { id: exact.id, username: exact.username, display_name: exact.profile.display_name };
      }
    } catch {}
    return null;
  };

  const executeSlashCommand = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    const parts = trimmed.slice(1).split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const args = parts.slice(1);
    setError(null);
    setSlashNotice(null);
    setPendingSlashConfirm(null);

    if (!cmd) return;

    if (cmd === 'serverinfo') {
      if (!community) {
        setError('/serverinfo is only available inside a community channel.');
        return;
      }
      const ownerMember = communityMembers.find((m) => m.user_id === community.owner_id);
      setEphemeralCard({
        title: community.name,
        subtitle: community.description || 'Community overview',
        rows: [
          { label: 'Owner', value: ownerMember ? `${ownerMember.user.profile.display_name} (@${ownerMember.user.username})` : `User #${community.owner_id ?? 'N/A'}` },
          { label: 'Visibility', value: community.visibility === 'public' ? 'Public (Discoverable)' : 'Private (Invite Only)' },
          { label: 'Members', value: String(communityMembers.length || community.member_count || 0) },
          { label: 'Channels', value: String(community.channels?.length || 0) },
          { label: 'Invite Code', value: community.invite_code },
        ],
      });
      setDraft('');
      return;
    }

    if (cmd === 'userinfo') {
      const targetArg = args[0];
      const target = targetArg
        ? await resolveUserTarget(targetArg)
        : {
            id: currentUser.id,
            username: currentUser.username,
            display_name: currentUser.profile.display_name,
            member: communityMembers.find((m) => m.user_id === currentUser.id),
          };
      if (!target) {
        setError(`User "${targetArg}" not found.`);
        return;
      }
      let publicProfile: PublicUser | null = target.member?.user || null;
      if (!publicProfile) {
        try {
          const prof = await api<{ user: PublicUser }>(`/users/${target.id}/profile`);
          publicProfile = prof.user;
        } catch {}
      }
      const memberRoleNames = target.member?.role_ids
        ?.map((rid) => community?.roles?.find((r) => r.id === rid)?.name)
        .filter(Boolean) as string[] | undefined;
      const rolesText = memberRoleNames?.length
        ? memberRoleNames.join(', ')
        : target.member?.top_role?.name
        ? target.member.top_role.name
        : target.member
        ? 'Member'
        : 'N/A';
      setEphemeralCard({
        title: publicProfile?.profile.display_name || target.display_name,
        subtitle: `@${target.username} · ${publicProfile?.status_presence || 'offline'}`,
        rows: [
          { label: 'Account Role', value: publicProfile?.role || 'user' },
          { label: 'Community Roles', value: rolesText },
          {
            label: 'Badges',
            value: publicProfile?.badges?.length ? publicProfile.badges.map((b) => b.name).join(', ') : 'None',
          },
          {
            label: 'Joined Relay',
            value: publicProfile?.created_at
              ? formatLocalizedDateTime(publicProfile.created_at, currentUser.timezone, currentUser.locale)
              : 'Unknown',
          },
        ],
      });
      setDraft('');
      return;
    }

    if (!community || !channel) {
      setError(`/${cmd} is only available inside a community channel.`);
      return;
    }

    if (cmd === 'slowmode') {
      const secs = args[0] !== undefined ? Number(args[0]) : 0;
      if (!Number.isFinite(secs) || secs < 0 || secs > 21600) {
        setError('Usage: /slowmode [seconds] (0 to 21600)');
        return;
      }
      const rounded = Math.round(secs);
      await api(`/channels/${channel.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ slowmode_seconds: rounded }),
      });
      setDraft('');
      setSlashNotice(rounded > 0 ? `Slowmode set to ${rounded}s in #${channel.name}.` : `Slowmode disabled in #${channel.name}.`);
      if (onCommunityUpdated) await onCommunityUpdated();
      return;
    }

    if (cmd === 'purge') {
      const count = args[0] ? Math.round(Number(args[0])) : 10;
      if (!Number.isFinite(count) || count < 1 || count > 100) {
        setError('Usage: /purge [count] (between 1 and 100)');
        return;
      }
      setPendingSlashConfirm({
        commandLabel: `/purge ${count}`,
        description: `Permanently delete the last ${count} message(s) in #${channel.name}?`,
        execute: async () => {
          const res = await api<{ purgedCount: number; purgedIds: number[] }>(`/channels/${channel.id}/purge`, {
            method: 'POST',
            body: JSON.stringify({ count }),
          });
          const deletedSet = new Set(res.purgedIds || []);
          onMessagesChange((prev) => prev.filter((m) => !deletedSet.has(m.id)));
          setDraft('');
          setSlashNotice(`Purged ${res.purgedCount} message(s) from #${channel.name}.`);
        },
      });
      return;
    }

    if (cmd === 'kick') {
      if (!args[0]) {
        setError('Usage: /kick @user [reason]');
        return;
      }
      const target = await resolveUserTarget(args[0]);
      if (!target) {
        setError(`Member "${args[0]}" not found.`);
        return;
      }
      const reason = args.slice(1).join(' ').trim();
      await api(`/communities/${community.id}/kick`, {
        method: 'POST',
        body: JSON.stringify({ userId: target.id, reason }),
      });
      setDraft('');
      setSlashNotice(`Kicked @${target.username} from ${community.name}.`);
      if (onCommunityUpdated) await onCommunityUpdated();
      return;
    }

    if (cmd === 'ban') {
      if (!args[0]) {
        setError('Usage: /ban @user [reason]');
        return;
      }
      const target = await resolveUserTarget(args[0]);
      if (!target) {
        setError(`User "${args[0]}" not found.`);
        return;
      }
      const reason = args.slice(1).join(' ').trim();
      setPendingSlashConfirm({
        commandLabel: `/ban @${target.username}`,
        description: `Ban @${target.username} from ${community.name}${reason ? ` (${reason})` : ''}? They will be removed and blocked from rejoining.`,
        execute: async () => {
          await api(`/communities/${community.id}/ban`, {
            method: 'POST',
            body: JSON.stringify({ userId: target.id, reason }),
          });
          setDraft('');
          setSlashNotice(`Banned @${target.username} from ${community.name}.`);
          if (onCommunityUpdated) await onCommunityUpdated();
        },
      });
      return;
    }

    if (cmd === 'unban') {
      if (!args[0]) {
        setError('Usage: /unban username');
        return;
      }
      const cleanName = args[0].replace(/^@/, '').toLowerCase();
      let targetId: number | null = null;
      let targetUsername = cleanName;
      try {
        const banRes = await api<{ bans: { user_id: number; username: string }[] }>(`/communities/${community.id}/bans`);
        const bannedMatch = banRes.bans.find((b) => b.username.toLowerCase() === cleanName);
        if (bannedMatch) {
          targetId = bannedMatch.user_id;
          targetUsername = bannedMatch.username;
        }
      } catch (err: any) {
        setError(err.message || 'Failed to look up community bans.');
        return;
      }
      if (!targetId) {
        const fallback = await resolveUserTarget(args[0]);
        if (fallback) {
          targetId = fallback.id;
          targetUsername = fallback.username;
        }
      }
      if (!targetId) {
        setError(`No banned user matching "${args[0]}" found.`);
        return;
      }
      await api(`/communities/${community.id}/bans/${targetId}`, { method: 'DELETE' });
      setDraft('');
      setSlashNotice(`Unbanned @${targetUsername} from ${community.name}.`);
      return;
    }

    if (cmd === 'timeout') {
      if (!args[0]) {
        setError('Usage: /timeout @user [minutes] [reason]');
        return;
      }
      const target = await resolveUserTarget(args[0]);
      if (!target) {
        setError(`Member "${args[0]}" not found.`);
        return;
      }
      const maybeMinutes = args[1] !== undefined && /^\d+$/.test(args[1]) ? Number(args[1]) : 10;
      const reasonStart = args[1] !== undefined && /^\d+$/.test(args[1]) ? 2 : 1;
      const reason = args.slice(reasonStart).join(' ').trim();
      await api(`/communities/${community.id}/timeout`, {
        method: 'POST',
        body: JSON.stringify({ userId: target.id, minutes: maybeMinutes, reason }),
      });
      setDraft('');
      setSlashNotice(
        maybeMinutes > 0
          ? `Timed out @${target.username} for ${maybeMinutes} minute(s).`
          : `Cleared timeout for @${target.username}.`
      );
      if (onCommunityUpdated) await onCommunityUpdated();
      return;
    }

    if (cmd === 'warn') {
      if (!args[0]) {
        setError('Usage: /warn @user [reason]');
        return;
      }
      const target = await resolveUserTarget(args[0]);
      if (!target) {
        setError(`Member "${args[0]}" not found.`);
        return;
      }
      const reason = args.slice(1).join(' ').trim() || 'Community conduct warning';
      await api(`/communities/${community.id}/warn`, {
        method: 'POST',
        body: JSON.stringify({ userId: target.id, reason }),
      });
      setDraft('');
      setSlashNotice(`Issued warning to @${target.username}.`);
      return;
    }

    setError(`Unknown command "/${cmd}". Type / to see available commands.`);
  };

  const sendPayload = async (opts?: { stickerId?: number; gifUrl?: string }) => {
    if (sending) return;
    if (!opts && !draft.trim() && attachments.length === 0) return;

    if (conversation?.type === 'dm') {
      const dmBlocked =
        conversation.dm_block_state && conversation.dm_block_state !== 'none'
          ? conversation.dm_block_state
          : otherDmUser && blockedIdSet.has(otherDmUser.id)
          ? 'blocked_by_me'
          : 'none';
      if (dmBlocked === 'blocked_by_me') {
        setError(
          `Message blocked: You have blocked @${otherDmUser?.username || 'this user'}. Unblock them to send or receive messages.`
        );
        return;
      }
      if (dmBlocked === 'blocked_by_other') {
        setError(
          `Message not delivered: @${otherDmUser?.username || 'This user'} has blocked direct messages with you.`
        );
        return;
      }
    }

    if (!opts && draft.trim().startsWith('/') && attachments.length === 0) {
      setSending(true);
      try {
        await executeSlashCommand(draft);
      } catch (err: any) {
        setError(err.message || 'Command failed.');
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    setError(null);
    setSlashNotice(null);
    try {
      const res = await api<{ message: Message }>('/messages', {
        method: 'POST',
        body: JSON.stringify({
          channelId: channel?.id || null,
          conversationId: conversation?.id || null,
          content: opts ? '' : draft.trim(),
          replyToId: replyTo?.id || null,
          attachments: opts ? [] : attachments,
          stickerId: opts?.stickerId || null,
          gifUrl: opts?.gifUrl || null,
        }),
      });
      onMessagesChange((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      if (!opts) {
        setDraft('');
        setAttachments([]);
        setReplyTo(null);
        onSendTyping(false);
      }
      if (channel && (channel.slowmode_seconds || 0) > 0) {
        setSlowmodeRemaining(channel.slowmode_seconds || 0);
      }
      setShowStickerPicker(false);
      setShowGifPicker(false);
    } catch (err: any) {
      if (err?.data?.retryAfterSeconds) {
        setSlowmodeRemaining(Number(err.data.retryAfterSeconds) || 0);
      }
      setError(err.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleEditSave = async (msgId: number) => {
    if (!editDraft.trim()) return;
    try {
      const res = await api<{ message: Message }>(`/messages/${msgId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editDraft.trim() }),
      });
      onMessagesChange((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      setEditingId(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (msgId: number) => {
    try {
      await api(`/messages/${msgId}`, { method: 'DELETE' });
      onMessagesChange((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePin = async (msgId: number) => {
    try {
      const res = await api<{ message: Message }>(`/messages/${msgId}/pin`, { method: 'POST' });
      onMessagesChange((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReact = async (msgId: number, emoji: string) => {
    try {
      const res = await api<{ message: Message }>(`/messages/${msgId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      onMessagesChange((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      setReactTargetId(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    try {
      const res = await api<{ messages: Message[] }>(`/messages/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchResults(res.messages);
    } catch {}
  };

  const customEmojis = assets.filter((a) => a.type === 'emoji');
  const stickers = assets.filter((a) => a.type === 'sticker');
  const pinnedMessages = messages.filter((m) => m.is_pinned === 1);
  const bgClass = CHAT_BACKGROUNDS[currentUser.profile?.chat_background || 'default'] || CHAT_BACKGROUNDS.default;
  const density = currentUser.profile?.message_style || 'cozy';

  useEffect(() => {
    if (!showGifPicker) return;
    let cancelled = false;
    setGifLoading(true);
    const t = window.setTimeout(async () => {
      try {
        const res = await api<{ externalProviderConfigured: boolean; items: any[] }>(
          `/media/gifs?q=${encodeURIComponent(gifQuery.trim())}`
        );
        if (!cancelled) {
          setGifExternalConfigured(res.externalProviderConfigured);
          setGifItems(res.items || []);
        }
      } catch {}
      if (!cancelled) setGifLoading(false);
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [showGifPicker, gifQuery]);

  useEffect(() => {
    if (!showStickerPicker) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      try {
        const res = await api<{ externalStickers: any[] }>(
          `/media/stickers?q=${encodeURIComponent(stickerQuery.trim())}`
        );
        if (!cancelled) {
          setExternalStickers(res.externalStickers || []);
        }
      } catch {}
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [showStickerPicker, stickerQuery]);

  const shortcodeMatch = useMemo(() => {
    const m = draft.match(/(?:^|\s)(:[a-zA-Z0-9_]{2,24})$/);
    if (!m) return null;
    return {
      token: m[1],
      results: searchShortcodeEmojis(m[1], customEmojis),
    };
  }, [draft, customEmojis]);

  const slashMatch = useMemo(() => {
    if (!draft.startsWith('/') || draft.includes(' ')) return null;
    const q = draft.slice(1).toLowerCase();
    const pool = SLASH_COMMANDS.filter((c) => (!c.communityOnly || Boolean(community)) && c.name.startsWith(q));
    return pool.length > 0 ? pool : null;
  }, [draft, community]);

  const mentionMatch = useMemo(() => {
    const m = draft.match(/(?:^|\s)@([a-zA-Z0-9_.-]{0,24})$/);
    if (!m) return null;
    const q = m[1].toLowerCase();
    const pool: PublicUser[] = community
      ? communityMembers.map((cm) => cm.user)
      : conversation?.participants || [];
    const filtered = pool
      .filter(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.profile.display_name.toLowerCase().includes(q)
      )
      .slice(0, 6);
    if (filtered.length === 0) return null;
    return { token: `@${m[1]}`, users: filtered };
  }, [draft, community, communityMembers, conversation?.participants]);

  const applyShortcode = (val: string) => {
    if (!shortcodeMatch) return;
    const idx = draft.lastIndexOf(shortcodeMatch.token);
    if (idx === -1) return;
    setDraft(draft.slice(0, idx) + val + ' ');
  };

  const applyMention = (username: string) => {
    if (!mentionMatch) return;
    const idx = draft.lastIndexOf(mentionMatch.token);
    if (idx === -1) return;
    setDraft(draft.slice(0, idx) + `@${username} `);
  };

  const trackRecentEmoji = (val: string) => {
    setRecentEmojis((prev) => [val, ...prev.filter((e) => e !== val)].slice(0, 16));
  };

  const handleUploadMediaAsGif = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('kind', 'gif');
      const res = await api<{ file: { url: string } }>('/upload', { method: 'POST', body: form });
      await sendPayload({ gifUrl: res.file.url });
    } catch (err: any) {
      setError(err.message || 'GIF upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadMediaAsSticker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('kind', 'sticker');
      const up = await api<{ file: { url: string; name: string } }>('/upload', { method: 'POST', body: form });
      const created = await api<{ asset: CustomAsset }>('/assets', {
        method: 'POST',
        body: JSON.stringify({
          type: 'sticker',
          name: up.file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Custom Sticker',
          asset_url: up.file.url,
          is_animated: file.type === 'image/gif' ? 1 : 0,
        }),
      });
      await sendPayload({ stickerId: created.asset.id });
    } catch (err: any) {
      setError(err.message || 'Sticker upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  const otherDmUser: PublicUser | undefined =
    conversation?.type === 'dm' ? conversation.participants.find((p) => p.id !== currentUser.id) : undefined;

  const dmBlockState: 'none' | 'blocked_by_me' | 'blocked_by_other' =
    conversation?.type === 'dm'
      ? conversation.dm_block_state && conversation.dm_block_state !== 'none'
        ? conversation.dm_block_state
        : otherDmUser && blockedIdSet.has(otherDmUser.id)
        ? 'blocked_by_me'
        : 'none'
      : 'none';

  const displayOtherDmUser = useMemo(() => {
    if (!otherDmUser) return undefined;
    const vo = currentUser.profile.theme_config?.viewerOverrides?.[String(otherDmUser.id)];
    const bs = currentUser.profile.theme_config?.blockSettings;
    return applyViewerUserOverride(otherDmUser, vo, blockedIdSet.has(otherDmUser.id), bs);
  }, [otherDmUser, currentUser.profile.theme_config, blockedIdSet]);

  const latestOwnMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].author_id === currentUser.id) return messages[i];
    }
    return null;
  }, [messages, currentUser.id]);

  const seenByUsers = useMemo(() => {
    if (!conversation || !latestOwnMsg || !conversation.read_states) return [];
    const readerIds = new Set(
      conversation.read_states
        .filter((rs) => rs.user_id !== currentUser.id && rs.last_read_message_id >= latestOwnMsg.id)
        .map((rs) => rs.user_id)
    );
    return conversation.participants.filter((p) => readerIds.has(p.id));
  }, [conversation, latestOwnMsg, currentUser.id]);

  const livePanelUser = useMemo(() => {
    if (!panelUser) return null;
    if (panelUser.id === currentUser.id) return currentUser;
    const baseUser =
      conversation?.participants.find((p) => p.id === panelUser.id) ||
      communityMembers.find((m) => m.user_id === panelUser.id)?.user ||
      messages.find((m) => m.author_id === panelUser.id)?.author ||
      panelUser;

    const vo = currentUser.profile.theme_config?.viewerOverrides?.[String(baseUser.id)];
    const bs = currentUser.profile.theme_config?.blockSettings;
    const isBlocked = blockedIdSet.has(baseUser.id);
    return applyViewerUserOverride(baseUser, vo, isBlocked, bs);
  }, [panelUser, currentUser, conversation?.participants, communityMembers, messages, blockedIdSet]);

  return (
    <div className={`flex flex-1 min-h-0 ${bgClass}`}>
      <div className="flex flex-1 flex-col min-w-0 min-h-0">
      {/* Contextual Channel/Conversation Bar */}
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3 bg-[#10131C]/70 backdrop-blur-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          {channel ? (
            <>
              {channel.type === 'announcement' ? (
                <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Hash className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <h2 className="font-display text-sm font-semibold text-white truncate">{channel.name}</h2>
              {channel.topic && (
                <>
                  <span aria-hidden="true" className="text-slate-600 hidden sm:inline">·</span>
                  <p className="text-xs text-slate-400 truncate hidden sm:block">{channel.topic}</p>
                </>
              )}
              {(channel.slowmode_seconds || 0) > 0 && (
                <span
                  title={`Slowmode enabled: ${channel.slowmode_seconds}s between messages`}
                  className="inline-flex items-center gap-1 text-[11px] text-amber-300 shrink-0"
                >
                  <Clock className="w-3 h-3" />
                  <span>{slowmodeRemaining > 0 ? `${slowmodeRemaining}s cooldown` : `${channel.slowmode_seconds}s slowmode`}</span>
                </span>
              )}
            </>
          ) : otherDmUser && displayOtherDmUser ? (
            <>
              <button
                type="button"
                onClick={() => onOpenProfile(otherDmUser.id)}
                title={`View @${otherDmUser.username}'s full profile`}
                className="rounded-full ring-2 ring-transparent hover:ring-blue-500/60 transition-all shrink-0"
              >
                <RelayAvatar user={displayOtherDmUser} size="xs" />
              </button>
              <button
                onClick={() => setPanelUser((prev) => (prev?.id === otherDmUser.id ? null : otherDmUser))}
                className="font-display text-sm font-semibold text-white hover:underline truncate"
              >
                {displayOtherDmUser.profile.display_name}
              </button>
              <span className="text-xs text-slate-500 hidden sm:inline">@{otherDmUser.username}</span>
            </>
          ) : (
            <h2 className="font-display text-sm font-semibold text-white truncate">
              {conversation?.name || 'Group Conversation'} ({conversation?.participants.length || 0})
            </h2>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {otherDmUser && onStartVoiceCall && (
            <button
              onClick={() => onStartVoiceCall(otherDmUser)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-emerald-600/20 hover:text-emerald-300 transition-colors"
              title="Start voice call"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Call</span>
            </button>
          )}
          {otherDmUser && (
            <button
              onClick={() => setPanelUser((prev) => (prev?.id === otherDmUser.id ? null : otherDmUser))}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                panelUser?.id === otherDmUser.id ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
              title="Toggle user profile panel"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Profile</span>
            </button>
          )}
          <button
            onClick={() => { setShowPinned((v) => !v); setShowSearch(false); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
              showPinned ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400 hover:bg-white/5 hover:text-white'
            }`}
            title="Pinned messages"
          >
            <Pin className="w-3.5 h-3.5" />
            <span className="tabular-nums hidden sm:inline">{pinnedMessages.length}</span>
          </button>
          <button
            onClick={() => { setShowSearch((v) => !v); setShowPinned(false); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
              showSearch ? 'bg-blue-600/20 text-blue-300' : 'text-slate-400 hover:bg-white/5 hover:text-white'
            }`}
            title="Search messages"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Search</span>
          </button>
        </div>
      </div>

      {/* Pinned Messages Drawer */}
      {showPinned && (
        <div className="border-b border-white/10 bg-[#131722] px-5 py-3 max-h-56 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-200">Pinned Messages ({pinnedMessages.length})</span>
            <button onClick={() => setShowPinned(false)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {pinnedMessages.length === 0 ? (
            <p className="text-xs text-slate-500">No pinned messages in this conversation yet.</p>
          ) : (
            <div className="space-y-2">
              {pinnedMessages.map((pm) => (
                <div key={pm.id} className="rounded-lg border border-white/10 bg-[#0C0E15] p-2.5 text-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(pm.author.id)}
                      className="font-medium text-white hover:underline"
                    >
                      {pm.author.profile.display_name}
                    </button>
                    <span className="font-mono tabular-nums">
                      {formatLocalizedDateTime(pm.created_at, currentUser.timezone, currentUser.locale, {
                        locale: currentUser.locale,
                        dateFormat: currentUser.profile.date_format,
                        timeFormat: currentUser.profile.time_format,
                      })}
                    </span>
                  </div>
                  <p className="text-slate-200">{pm.content || 'Attachment'}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search Drawer */}
      {showSearch && (
        <div className="border-b border-white/10 bg-[#131722] px-5 py-3 max-h-64 overflow-y-auto">
          <form onSubmit={runSearch} className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search across your accessible messages..."
              className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button type="submit" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500">
              Find
            </button>
            <button type="button" onClick={() => setShowSearch(false)} className="text-slate-400 hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </form>
          {searchResults.length > 0 && (
            <div className="mt-3 space-y-2">
              {searchResults.map((sr) => (
                <div key={sr.id} className="rounded-lg border border-white/10 bg-[#0C0E15] p-2.5 text-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(sr.author.id)}
                      className="font-medium text-white hover:underline"
                    >
                      {sr.author.profile.display_name}
                    </button>
                    <span className="font-mono tabular-nums">
                      {formatLocalizedDateTime(sr.created_at, currentUser.timezone, currentUser.locale, {
                        locale: currentUser.locale,
                        dateFormat: currentUser.profile.date_format,
                        timeFormat: currentUser.profile.time_format,
                      })}
                    </span>
                  </div>
                  <p className="text-slate-200">{sr.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Message Stream */}
      <div ref={streamRef} className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-1">
        {hasMoreMessages && onLoadMore && (
          <div className="flex justify-center pb-3">
            <button
              type="button"
              disabled={loadingMore}
              onClick={async () => {
                const el = streamRef.current;
                const prevHeight = el?.scrollHeight || 0;
                await onLoadMore();
                if (el) {
                  requestAnimationFrame(() => {
                    el.scrollTop = el.scrollHeight - prevHeight;
                  });
                }
              }}
              className="rounded-lg border border-white/10 bg-[#131722] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:border-blue-500/40 hover:text-white disabled:opacity-50"
            >
              {loadingMore ? 'Loading earlier messages...' : 'Load older messages'}
            </button>
          </div>
        )}
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center py-12">
            <div className="rounded-xl border border-white/10 bg-[#10131C] p-6 max-w-md">
              <h3 className="font-display text-base font-semibold text-white">
                {channel ? `Welcome to #${channel.name}` : 'Start the conversation'}
              </h3>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                {channel?.topic || 'Messages sync in real time across timezones. Share files, reactions, stickers, or replies.'}
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.author_id === currentUser.id;
            const authorOverride = !isOwn
              ? currentUser.profile.theme_config?.viewerOverrides?.[String(msg.author_id)]
              : undefined;
            const hideBlockedMsgs = Boolean(currentUser.profile.theme_config?.blockSettings?.hideBlockedMessages);
            const shouldCollapseMsg =
              !isOwn &&
              !revealedBlockedIds[msg.id] &&
              ((hideBlockedMsgs && blockedIdSet.has(msg.author_id)) || Boolean(authorOverride?.previewAsBlocked));

            if (shouldCollapseMsg) {
              return (
                <div
                  key={msg.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-1.5 text-[11px] text-slate-400"
                >
                  <span>
                    Message hidden (Only for you — @{msg.author.username})
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(msg.author.id)}
                      className="text-slate-300 hover:text-white underline"
                    >
                      Block &amp; View Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevealedBlockedIds((prev) => ({ ...prev, [msg.id]: true }))}
                      className="text-blue-400 hover:underline"
                    >
                      Show
                    </button>
                  </div>
                </div>
              );
            }

            const timePrefs = {
              locale: currentUser.locale,
              dateFormat: currentUser.profile.date_format,
              timeFormat: currentUser.profile.time_format,
            };
            const localTime = formatLocalizedTime(msg.created_at, currentUser.timezone, currentUser.locale, timePrefs);
            const fullTime = formatLocalizedDateTime(msg.created_at, currentUser.timezone, currentUser.locale, timePrefs);
            const displayAuthor = isOwn
              ? msg.author
              : applyViewerUserOverride(
                  msg.author,
                  authorOverride,
                  blockedIdSet.has(msg.author_id),
                  currentUser.profile.theme_config?.blockSettings
                );

            return (
              <div
                key={msg.id}
                className={`group relative flex items-start gap-3.5 rounded-lg px-2.5 ${
                  density === 'compact' ? 'py-1' : density === 'minimal' ? 'py-1.5' : 'py-2'
                } hover:bg-white/[0.03] transition-colors ${msg.is_pinned ? 'bg-amber-500/[0.04]' : ''}`}
              >
                {density !== 'compact' && (
                  <button onClick={() => onOpenProfile(msg.author.id)} className="mt-0.5 shrink-0">
                    <RelayAvatar user={displayAuthor} size="sm" showPresence={false} />
                  </button>
                )}

                <div className="min-w-0 flex-1">
                  {msg.reply_preview && (
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Reply className="w-3 h-3 text-blue-400" />
                      <span className="font-medium text-slate-300">{msg.reply_preview.author_name}</span>
                      <span className="truncate max-w-xs text-slate-500">{msg.reply_preview.content || 'Attachment'}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-baseline gap-2">
                    <button
                      onClick={() => onOpenProfile(msg.author.id)}
                      className="text-sm font-semibold text-white hover:underline"
                    >
                      {displayAuthor.profile.display_name}
                    </button>
                    <BadgeStrip badges={displayAuthor.badges} max={3} />
                    <span
                      title={fullTime}
                      className="font-mono tabular-nums text-[11px] text-slate-500"
                    >
                      {localTime}
                    </span>
                    {msg.edited_at && <span className="text-[11px] text-slate-500">(edited)</span>}
                    {msg.is_pinned === 1 && <span className="text-[11px] text-amber-400">Pinned</span>}
                  </div>

                  {editingId === msg.id ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleEditSave(msg.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="flex-1 rounded-lg border border-blue-500/40 bg-[#090B10] px-3 py-1.5 text-sm text-white focus:outline-none"
                      />
                      <button
                        onClick={() => handleEditSave(msg.id)}
                        className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs text-white hover:bg-blue-500"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    msg.content && (
                      <p className="mt-0.5 text-[15px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>
                    )
                  )}

                  {/* Relay Boost Sticker */}
                  {msg.sticker && (
                    msg.sticker.asset_url.startsWith('/api/uploads/') || msg.sticker.asset_url.startsWith('http') ? (
                      <div className="mt-2 inline-block overflow-hidden rounded-xl border border-white/10 bg-[#10131C] p-1">
                        <img
                          src={msg.sticker.asset_url}
                          alt={msg.sticker.name}
                          referrerPolicy="no-referrer"
                          className="max-h-36 max-w-[160px] object-contain rounded-lg"
                        />
                      </div>
                    ) : (
                      <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-blue-500/30 bg-gradient-to-r from-blue-600/20 to-sky-500/10 px-4 py-2.5">
                        <Sticker className="w-4 h-4 text-blue-400 shrink-0" />
                        <span className="font-display text-xs font-bold tracking-wide text-blue-200">
                          {msg.sticker.asset_url}
                        </span>
                      </div>
                    )
                  )}

                  {/* GIF Display */}
                  {msg.gif_url && (
                    <div className="mt-2 max-w-xs overflow-hidden rounded-lg border border-white/10 bg-[#10131C]">
                      {msg.gif_url.startsWith('card:') ? (
                        <div className="px-4 py-3 text-xs font-display font-bold tracking-wide text-sky-300">
                          {msg.gif_url.slice(5)}
                        </div>
                      ) : (
                        <img
                          src={msg.gif_url}
                          alt="Shared GIF"
                          referrerPolicy="no-referrer"
                          className="max-h-56 w-full object-cover"
                        />
                      )}
                    </div>
                  )}

                  {/* File & Image Attachments */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {msg.attachments.map((att, idx) =>
                        att.mime?.startsWith('image/') ? (
                          <a
                            key={idx}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block max-w-sm overflow-hidden rounded-lg border border-white/10 bg-[#10131C]"
                          >
                            <img src={att.url} alt={att.name} className="max-h-64 w-auto object-contain" />
                          </a>
                        ) : (
                          <a
                            key={idx}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#10131C] px-3 py-2 text-xs text-slate-200 hover:border-blue-500/40"
                          >
                            <FileText className="w-4 h-4 text-blue-400" />
                            <span className="truncate max-w-[180px]">{att.name}</span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {Math.max(1, Math.round(att.size / 1024))}KB
                            </span>
                          </a>
                        )
                      )}
                    </div>
                  )}

                  {/* Reactions */}
                  {msg.reactions && msg.reactions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {msg.reactions.map((r) => {
                        const mine = r.user_ids.includes(currentUser.id);
                        return (
                          <button
                            key={r.emoji}
                            onClick={() => handleReact(msg.id, r.emoji)}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs transition-colors ${
                              mine
                                ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span className="font-mono tabular-nums text-[11px]">{r.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Hover Action Bar */}
                <div className="hidden group-hover:flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#131722] p-0.5 shadow-lg shrink-0">
                  <div className="relative">
                    <button
                      onClick={() => setReactTargetId(reactTargetId === msg.id ? null : msg.id)}
                      title="React"
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Smile className="w-3.5 h-3.5" />
                    </button>
                    {reactTargetId === msg.id && (
                      <div className="absolute right-0 top-8 z-30">
                        <EmojiPicker
                          compact
                          customEmojis={customEmojis}
                          recentEmojis={recentEmojis}
                          onSelect={(em) => {
                            trackRecentEmoji(em);
                            handleReact(msg.id, em);
                          }}
                          onClose={() => setReactTargetId(null)}
                        />
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => setReplyTo(msg)}
                    title="Reply"
                    className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <Reply className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handlePin(msg.id)}
                    title={msg.is_pinned ? 'Unpin' : 'Pin'}
                    className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-amber-400"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  {isOwn && (
                    <button
                      onClick={() => {
                        setEditingId(msg.id);
                        setEditDraft(msg.content);
                      }}
                      title="Edit"
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(isOwn || canDeleteAnyMessage) && (
                    <button
                      onClick={() => handleDelete(msg.id)}
                      title="Delete"
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!isOwn && (
                    <button
                      onClick={() => onReportMessage(msg)}
                      title="Report message"
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-red-400"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Typing Indicator + Real-Time Read Receipts */}
      <div className="px-6 h-6 flex items-center justify-between text-[11px] text-slate-400">
        <div>
          {typingUsers.length > 0 && (
            <span>
              {typingUsers.map((t) => t.display_name).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
            </span>
          )}
        </div>
        {conversation && latestOwnMsg && (
          <span className="inline-flex items-center gap-1 text-slate-400">
            {seenByUsers.length > 0 ? (
              <>
                <CheckCheck className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-blue-300">
                  Seen by {seenByUsers.map((u) => u.profile.display_name).join(', ')}
                </span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-slate-500">Delivered</span>
              </>
            )}
          </span>
        )}
      </div>

      {/* Composer */}
      <div className="relative px-4 sm:px-6 pb-4 pt-1">
        {dmBlockState !== 'none' && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            <div className="flex items-center gap-2 min-w-0">
              <Ban className="w-4 h-4 text-red-400 shrink-0" />
              <span>
                {dmBlockState === 'blocked_by_me'
                  ? `You blocked @${otherDmUser?.username || 'this user'}. Neither of you can send or receive direct messages until unblocked.`
                  : `@${otherDmUser?.username || 'This user'} has blocked direct messages with you. You cannot send messages here.`}
              </span>
            </div>
            {dmBlockState === 'blocked_by_me' && otherDmUser && onToggleBlock && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onToggleBlock(otherDmUser.id, false);
                    setError(null);
                  } catch (err: any) {
                    setError(err?.message || 'Could not unblock user.');
                  }
                }}
                className="rounded-lg border border-amber-500/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30 shrink-0"
              >
                Unblock
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            <span>{error}</span>
            <button onClick={() => setError(null)}><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {slashNotice && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <span>{slashNotice}</span>
            <button onClick={() => setSlashNotice(null)}><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {pendingSlashConfirm && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-amber-200">Confirm {pendingSlashConfirm.commandLabel}</div>
              <div className="text-slate-300">{pendingSlashConfirm.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const fn = pendingSlashConfirm.execute;
                  setPendingSlashConfirm(null);
                  setSending(true);
                  try {
                    await fn();
                  } catch (err: any) {
                    setError(err.message || 'Action failed.');
                  } finally {
                    setSending(false);
                  }
                }}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setPendingSlashConfirm(null)}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {ephemeralCard && (
          <div className="mb-2 rounded-xl border border-blue-500/30 bg-[#131722] p-3.5 text-xs space-y-2 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-blue-400" />
                  {ephemeralCard.title}
                </div>
                {ephemeralCard.subtitle && (
                  <div className="text-[11px] text-slate-400 mt-0.5">{ephemeralCard.subtitle}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEphemeralCard(null)}
                className="text-slate-400 hover:text-white"
                title="Dismiss card"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-white/10">
              {ephemeralCard.rows.map((r) => (
                <div key={r.label}>
                  <div className="text-[10px] text-slate-500 uppercase tracking-wider">{r.label}</div>
                  <div className="text-slate-200 font-medium break-words">{r.value}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {replyTo && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-white/10 bg-[#131722] px-3 py-1.5 text-xs text-slate-300">
            <div className="flex items-center gap-2 truncate">
              <Reply className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Replying to <strong>{replyTo.author.profile.display_name}</strong>: {replyTo.content.slice(0, 60)}</span>
            </div>
            <button onClick={() => setReplyTo(null)} className="text-slate-400 hover:text-white"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((att, idx) => (
              <div key={idx} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#131722] px-2.5 py-1 text-xs text-slate-200">
                <Paperclip className="w-3 h-3 text-blue-400" />
                <span className="truncate max-w-[150px]">{att.name}</span>
                <button onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-400">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Emoji Picker Popover */}
        {showEmojiPicker && (
          <div className="absolute bottom-20 right-6 z-30">
            <EmojiPicker
              customEmojis={customEmojis}
              recentEmojis={recentEmojis}
              onSelect={(em) => {
                trackRecentEmoji(em);
                setDraft((d) => d + em);
              }}
              onClose={() => setShowEmojiPicker(false)}
            />
          </div>
        )}

        {/* Sticker Picker Popover */}
        {showStickerPicker && (
          <div className="absolute bottom-20 right-6 z-30 w-80 sm:w-96 rounded-xl border border-white/10 bg-[#131722] p-3 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Stickers & Uploads</span>
              <div className="flex items-center gap-1.5">
                <input
                  ref={stickerUploadRef}
                  type="file"
                  accept="image/png,image/webp,image/gif,image/jpeg,image/avif"
                  onChange={handleUploadMediaAsSticker}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => stickerUploadRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  <Upload className="w-3 h-3" /> Upload
                </button>
                <button onClick={() => setShowStickerPicker(false)} className="text-slate-400 hover:text-white"><X className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
              <input
                type="text"
                value={stickerQuery}
                onChange={(e) => setStickerQuery(e.target.value)}
                placeholder="Search stickers..."
                className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {externalStickers.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5">
                  {externalStickers.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => sendPayload({ gifUrl: st.url })}
                      className="rounded-lg border border-white/10 bg-[#090B10] p-1 hover:border-blue-500/50 overflow-hidden"
                    >
                      <img src={st.previewUrl} alt={st.title} referrerPolicy="no-referrer" className="h-20 w-full object-contain" />
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                {stickers
                  .filter(
                    (st) =>
                      !stickerQuery.trim() ||
                      st.name.toLowerCase().includes(stickerQuery.toLowerCase()) ||
                      st.asset_url.toLowerCase().includes(stickerQuery.toLowerCase())
                  )
                  .map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => sendPayload({ stickerId: st.id })}
                      className="w-full flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-left text-xs hover:border-blue-500/40"
                    >
                      <span className="font-medium text-white truncate">{st.name}</span>
                      {st.asset_url.startsWith('/api/uploads/') || st.asset_url.startsWith('http') ? (
                        <img src={st.asset_url} alt={st.name} className="w-8 h-8 object-contain rounded shrink-0" />
                      ) : (
                        <span className="text-[11px] text-blue-400 truncate max-w-[150px]">{st.asset_url}</span>
                      )}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* GIF Picker Popover */}
        {showGifPicker && (
          <div className="absolute bottom-20 right-6 z-30 w-80 sm:w-96 rounded-xl border border-white/10 bg-[#131722] p-3 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">GIF Library & Uploads</span>
              <div className="flex items-center gap-1.5">
                <input
                  ref={gifUploadRef}
                  type="file"
                  accept="image/gif,image/webp,image/png,image/jpeg"
                  onChange={handleUploadMediaAsGif}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => gifUploadRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  <Upload className="w-3 h-3" /> Upload GIF
                </button>
                <button onClick={() => setShowGifPicker(false)} className="text-slate-400 hover:text-white"><X className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
              <input
                type="text"
                value={gifQuery}
                onChange={(e) => setGifQuery(e.target.value)}
                placeholder={gifExternalConfigured ? 'Search trending or GIPHY GIFs...' : 'Search uploaded GIFs or reaction cards...'}
                className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div className="max-h-56 overflow-y-auto space-y-2">
              {gifLoading && <div className="py-4 text-center text-xs text-slate-400">Loading GIFs...</div>}
              {!gifLoading && gifItems.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5">
                  {gifItems.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => sendPayload({ gifUrl: g.url })}
                      className="rounded-lg border border-white/10 bg-[#090B10] overflow-hidden hover:border-blue-500/50"
                      title={g.title}
                    >
                      <img src={g.previewUrl} alt={g.title} referrerPolicy="no-referrer" className="h-24 w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {CURATED_GIFS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() => sendPayload({ gifUrl: `card:${g.text}` })}
                    className="rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-left text-xs text-sky-300 hover:border-blue-500/40"
                  >
                    <div className="font-medium text-white">{g.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 truncate">{g.text}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1 border-t border-white/10">
              <input
                type="url"
                value={customGifUrl}
                onChange={(e) => setCustomGifUrl(e.target.value)}
                placeholder="https://... paste GIF URL"
                className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (customGifUrl.trim()) {
                    sendPayload({ gifUrl: customGifUrl.trim() });
                    setCustomGifUrl('');
                  }
                }}
                className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs text-white hover:bg-blue-500"
              >
                Send
              </button>
            </div>
          </div>
        )}

        {/* Slash Command Autocomplete */}
        {slashMatch && (
          <div className="mb-2 rounded-xl border border-white/10 bg-[#131722] p-1.5 shadow-xl max-h-52 overflow-y-auto space-y-0.5">
            {slashMatch.map((cmd) => (
              <button
                key={cmd.name}
                type="button"
                onClick={() => setDraft(`/${cmd.name} `)}
                className="w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 text-left"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Terminal className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="font-mono font-semibold text-white">{cmd.syntax}</span>
                </span>
                <span className="text-[11px] text-slate-400 truncate">{cmd.description}</span>
              </button>
            ))}
          </div>
        )}

        {/* @Member Mention Autocomplete */}
        {!slashMatch && mentionMatch && (
          <div className="mb-2 rounded-xl border border-white/10 bg-[#131722] p-1.5 shadow-xl max-h-48 overflow-y-auto space-y-0.5">
            {mentionMatch.users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => applyMention(u.username)}
                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 text-left"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <RelayAvatar user={u} size="xs" showPresence={false} />
                  <span className="font-medium text-white truncate">{u.profile.display_name}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-400">@{u.username}</span>
              </button>
            ))}
          </div>
        )}

        {/* :shortcode: Autocomplete */}
        {!slashMatch && shortcodeMatch && shortcodeMatch.results.length > 0 && (
          <div className="mb-2 rounded-xl border border-white/10 bg-[#131722] p-1.5 shadow-xl max-h-44 overflow-y-auto space-y-0.5">
            {shortcodeMatch.results.map((item) => (
              <button
                key={item.shortcode}
                type="button"
                onClick={() => applyShortcode(item.value)}
                className="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  <span className="text-base">{item.isImage ? '✨' : item.value}</span>
                  <span className="font-mono text-white">{item.shortcode}</span>
                </span>
                <span className="text-slate-400 capitalize truncate max-w-[160px]">{item.label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#131722] px-3 py-2">
          <input ref={fileInputRef} type="file" onChange={handleFileSelect} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            title="Attach file or image"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && slashMatch && slashMatch.length > 0) {
                e.preventDefault();
                setDraft(`/${slashMatch[0].name} `);
                return;
              }
              if (e.key === 'Tab' && !slashMatch && mentionMatch && mentionMatch.users.length > 0) {
                e.preventDefault();
                applyMention(mentionMatch.users[0].username);
                return;
              }
              if (e.key === 'Tab' && !slashMatch && shortcodeMatch && shortcodeMatch.results.length > 0) {
                e.preventDefault();
                applyShortcode(shortcodeMatch.results[0].value);
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendPayload();
              }
            }}
            placeholder={
              uploading
                ? 'Uploading attachment...'
                : channel
                ? `Message #${channel.name}${community ? ' or type / for commands' : ''}`
                : otherDmUser
                ? `Message @${otherDmUser.username}`
                : 'Message group'
            }
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={() => { setShowGifPicker((v) => !v); setShowEmojiPicker(false); setShowStickerPicker(false); }}
            title="GIF"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <ImageIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => { setShowStickerPicker((v) => !v); setShowEmojiPicker(false); setShowGifPicker(false); }}
            title="Stickers"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <Sticker className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => { setShowEmojiPicker((v) => !v); setShowStickerPicker(false); setShowGifPicker(false); }}
            title="Emojis"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <Smile className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => sendPayload()}
            disabled={sending || (!draft.trim() && attachments.length === 0)}
            title="Send message"
            className="rounded-lg bg-blue-600 p-2 text-white hover:bg-blue-500 disabled:opacity-40 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
      </div>

      {/* In-Conversation Profile Preview Drawer */}
      {livePanelUser && (
        <aside className="hidden lg:flex w-80 flex-col border-l border-white/10 bg-[#0E1119] overflow-y-auto p-3 shrink-0">
          <ProfileCardSurface
            user={livePanelUser}
            topRightAction={
              <button
                onClick={() => setPanelUser(null)}
                className="rounded-full bg-black/50 p-1.5 text-slate-200 hover:bg-black/80"
                title="Close profile panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            }
            actionsRow={
              <div className="flex flex-wrap gap-2">
                {onStartVoiceCall && livePanelUser.id !== currentUser.id && (
                  <button
                    onClick={() => onStartVoiceCall(livePanelUser)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                  >
                    <Phone className="w-3.5 h-3.5" /> Voice Call
                  </button>
                )}
                <button
                  onClick={() => onOpenProfile(livePanelUser.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  Full Profile
                </button>
                {onToggleBlock && livePanelUser.id !== currentUser.id && (
                  <BlockActionButton
                    config={
                      currentUser.profile.theme_config?.viewerOverrides?.[String(livePanelUser.id)]?.blockButton ||
                      currentUser.profile.theme_config?.blockButton
                    }
                    isBlocked={blockedIdSet.has(livePanelUser.id)}
                    disabled={panelBusy}
                    compact
                    onClick={async () => {
                      const nextBlock = !blockedIdSet.has(livePanelUser.id);
                      setPanelBusy(true);
                      setPanelFeedback(null);
                      try {
                        await onToggleBlock(livePanelUser.id, nextBlock);
                        setPanelFeedback({
                          type: 'ok',
                          text: nextBlock
                            ? `Blocked @${livePanelUser.username}. Hidden on your side.`
                            : `Unblocked @${livePanelUser.username}.`,
                        });
                      } catch (err: any) {
                        setPanelFeedback({
                          type: 'err',
                          text: err?.message || 'Could not update block state.',
                        });
                      } finally {
                        setPanelBusy(false);
                      }
                    }}
                  />
                )}
              </div>
            }
          >
            {panelFeedback && (
              <div
                className={`mb-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  panelFeedback.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/30 bg-red-500/10 text-red-200'
                }`}
              >
                {panelFeedback.text}
              </div>
            )}
            <div className="text-[11px] text-slate-400">
              Member since{' '}
              {formatLocalizedDateTime(livePanelUser.created_at, currentUser.timezone, currentUser.locale, {
                locale: currentUser.locale,
                dateFormat: currentUser.profile.date_format,
                timeFormat: currentUser.profile.time_format,
              })}
            </div>
          </ProfileCardSurface>
        </aside>
      )}
    </div>
  );
}
