import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Command,
  Flag,
  Hash,
  Image as ImageIcon,
  MessageSquare,
  Palette,
  RotateCcw,
  Settings,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Community, Conversation, PublicUser } from '../types';
import type { BoostStudioMode } from './RelayBoostModal';

interface SlashCommandItem {
  cmd: string;
  label: string;
  desc: string;
  icon: 'user' | 'palette' | 'image' | 'sparkles' | 'reset' | 'save' | 'settings';
  run: (arg?: string) => void | Promise<void>;
}

export function CommandPalette({
  communities,
  conversations,
  friends,
  onClose,
  onSelectChannel,
  onSelectConversation,
  onOpenFriends,
  onOpenRelayBoost,
  onOpenSettings,
  onOpenOwnProfile,
  onResetProfileAppearance,
  onSaveThemePreset,
}: {
  communities: Community[];
  conversations: Conversation[];
  friends: PublicUser[];
  onClose: () => void;
  onSelectChannel: (communityId: number, channelId: number) => void;
  onSelectConversation: (convId: number) => void;
  onOpenFriends: () => void;
  onOpenRelayBoost: (mode?: BoostStudioMode) => void;
  onOpenSettings: (tab?: 'account' | 'language' | 'privacy' | 'notifications' | 'security') => void;
  onOpenOwnProfile: () => void;
  onResetProfileAppearance: () => Promise<void>;
  onSaveThemePreset: (name?: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const q = query.toLowerCase().trim();

  const slashCommands = useMemo<SlashCommandItem[]>(
    () => [
      {
        cmd: '/profile',
        label: '/profile',
        desc: 'Open your profile card',
        icon: 'user',
        run: () => {
          onOpenOwnProfile();
          onClose();
        },
      },
      {
        cmd: '/profile edit',
        label: '/profile edit',
        desc: 'Edit display name, bio, and avatar',
        icon: 'settings',
        run: () => {
          onOpenSettings('account');
          onClose();
        },
      },
      {
        cmd: '/profile banner',
        label: '/profile banner',
        desc: 'Open banner upload & crop editor',
        icon: 'image',
        run: () => {
          onOpenRelayBoost('uploads');
          onClose();
        },
      },
      {
        cmd: '/profile theme',
        label: '/profile theme',
        desc: 'Customize theme colors, gradients & opacity',
        icon: 'palette',
        run: () => {
          onOpenRelayBoost('advanced');
          onClose();
        },
      },
      {
        cmd: '/profile decoration',
        label: '/profile decoration',
        desc: 'Choose avatar frame decorations',
        icon: 'sparkles',
        run: () => {
          onOpenRelayBoost('mix');
          onClose();
        },
      },
      {
        cmd: '/profile effects',
        label: '/profile effects',
        desc: 'Configure animated profile effects',
        icon: 'sparkles',
        run: () => {
          onOpenRelayBoost('mix');
          onClose();
        },
      },
      {
        cmd: '/profile status',
        label: '/profile status',
        desc: 'Set or update your custom status',
        icon: 'settings',
        run: () => {
          onOpenSettings('account');
          onClose();
        },
      },
      {
        cmd: '/profile preview',
        label: '/profile preview',
        desc: 'Preview your live profile card',
        icon: 'user',
        run: () => {
          onOpenOwnProfile();
          onClose();
        },
      },
      {
        cmd: '/profile reset',
        label: '/profile reset',
        desc: 'Reset profile appearance to default',
        icon: 'reset',
        run: async () => {
          await onResetProfileAppearance();
          setStatusFeedback('Profile appearance reset to default.');
        },
      },
      {
        cmd: '/theme save',
        label: '/theme save',
        desc: 'Save current look as a reusable preset (optionally add a name)',
        icon: 'save',
        run: async (arg?: string) => {
          await onSaveThemePreset(arg);
          setStatusFeedback(arg ? `Saved theme "${arg}".` : 'Saved current profile theme.');
        },
      },
    ],
    [onClose, onOpenOwnProfile, onOpenRelayBoost, onOpenSettings, onResetProfileAppearance, onSaveThemePreset]
  );

  const matchingSlash = useMemo(() => {
    if (!q) return slashCommands;
    if (q.startsWith('/theme save')) {
      return slashCommands.filter((c) => c.cmd === '/theme save');
    }
    return slashCommands.filter(
      (c) => c.cmd.includes(q) || c.desc.toLowerCase().includes(q)
    );
  }, [q, slashCommands]);

  const channelItems = communities.flatMap((c) =>
    (c.channels || []).map((ch) => ({
      id: ch.id,
      communityId: c.id,
      label: `#${ch.name}`,
      sub: c.name,
    }))
  );

  const filteredChannels = channelItems.filter(
    (item) => item.label.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q)
  );
  const filteredFriends = friends.filter(
    (f) => f.profile.display_name.toLowerCase().includes(q) || f.username.toLowerCase().includes(q)
  );

  const executeCommand = async (item: SlashCommandItem) => {
    const rawTrimmed = query.trim();
    const arg =
      item.cmd === '/theme save' && rawTrimmed.toLowerCase().startsWith('/theme save ')
        ? rawTrimmed.slice('/theme save '.length).trim()
        : undefined;
    await item.run(arg);
  };

  const renderCmdIcon = (kind: SlashCommandItem['icon']) => {
    switch (kind) {
      case 'user':
        return <User className="w-4 h-4 text-blue-400" />;
      case 'palette':
        return <Palette className="w-4 h-4 text-sky-400" />;
      case 'image':
        return <ImageIcon className="w-4 h-4 text-emerald-400" />;
      case 'sparkles':
        return <Sparkles className="w-4 h-4 text-sky-300" />;
      case 'reset':
        return <RotateCcw className="w-4 h-4 text-amber-400" />;
      case 'save':
        return <BookmarkPlus className="w-4 h-4 text-emerald-400" />;
      default:
        return <Settings className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-20 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-white/10 bg-[#10131C] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <Command className="w-4 h-4 text-blue-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setStatusFeedback(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && q.startsWith('/') && matchingSlash.length > 0) {
                e.preventDefault();
                executeCommand(matchingSlash[0]);
              }
            }}
            placeholder="Jump to channels, friends, or type /profile, /theme save..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>

        {statusFeedback && (
          <div className="border-b border-emerald-500/20 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
            {statusFeedback}
          </div>
        )}

        <div className="max-h-96 overflow-y-auto p-2 space-y-1 text-xs">
          {!q.startsWith('/') && (
            <>
              <button
                onClick={() => { onOpenFriends(); onClose(); }}
                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-slate-200 hover:bg-white/5"
              >
                <Users className="w-4 h-4 text-blue-400" />
                <span>Friends & Direct Messages</span>
              </button>
              <button
                onClick={() => { onOpenRelayBoost('presets'); onClose(); }}
                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-slate-200 hover:bg-white/5"
              >
                <Sparkles className="w-4 h-4 text-sky-400" />
                <span>Open Relay Boost Studio (Free Customisation)</span>
              </button>
              <button
                onClick={() => { onOpenSettings('account'); onClose(); }}
                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-slate-200 hover:bg-white/5"
              >
                <Settings className="w-4 h-4 text-slate-400" />
                <span>Account & Language Settings</span>
              </button>
            </>
          )}

          {matchingSlash.length > 0 && (
            <div className="pt-1">
              <div className="px-3 py-1 text-[11px] font-medium text-slate-500">Profile & Theme Commands</div>
              {matchingSlash.map((item) => (
                <button
                  key={item.cmd}
                  onClick={() => executeCommand(item)}
                  className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-slate-200 hover:bg-white/5"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {renderCmdIcon(item.icon)}
                    <span className="font-mono text-white shrink-0">{item.label}</span>
                  </span>
                  <span className="text-slate-400 truncate">{item.desc}</span>
                </button>
              ))}
            </div>
          )}

          {!q.startsWith('/') && (
            <>
              {filteredChannels.slice(0, 6).map((ch) => (
                <button
                  key={`ch-${ch.id}`}
                  onClick={() => { onSelectChannel(ch.communityId, ch.id); onClose(); }}
                  className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-slate-200 hover:bg-white/5"
                >
                  <span className="flex items-center gap-2">
                    <Hash className="w-3.5 h-3.5 text-slate-400" />
                    <span>{ch.label}</span>
                  </span>
                  <span className="text-slate-500">{ch.sub}</span>
                </button>
              ))}

              {conversations.slice(0, 4).map((cv) => (
                <button
                  key={`cv-${cv.id}`}
                  onClick={() => { onSelectConversation(cv.id); onClose(); }}
                  className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-slate-200 hover:bg-white/5"
                >
                  <span className="flex items-center gap-2">
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{cv.name || cv.participants.map((p) => p.profile.display_name).join(', ')}</span>
                  </span>
                  <span className="text-slate-500 uppercase">{cv.type}</span>
                </button>
              ))}

              {filteredFriends.slice(0, 4).map((f) => (
                <button
                  key={`fr-${f.id}`}
                  onClick={() => { onOpenFriends(); onClose(); }}
                  className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-slate-200 hover:bg-white/5"
                >
                  <span>{f.profile.display_name} (@{f.username})</span>
                  <span className="text-slate-500">Friend</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ReportModal({
  targetUserId,
  targetMessageId,
  communityId,
  onClose,
}: {
  targetUserId?: number | null;
  targetMessageId?: number | null;
  communityId?: number | null;
  onClose: () => void;
}) {
  const [category, setCategory] = useState('Harassment');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const finalCategory = category === 'Other' ? (customCategory.trim() || 'Other') : category;
    try {
      await api('/reports', {
        method: 'POST',
        body: JSON.stringify({ targetUserId, targetMessageId, communityId, category: finalCategory, description }),
      });
      setSubmitted(true);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#10131C] p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-red-400" />
            <h3 className="font-display text-base font-bold text-white">Submit Safety Report</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>

        {submitted ? (
          <div className="space-y-4 text-xs text-slate-300">
            <p>Your report has been logged and queued for authorised moderation review.</p>
            <button onClick={onClose} className="w-full rounded-lg bg-blue-600 px-4 py-2 text-white">Done</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {err && <div className="text-xs text-red-400">{err}</div>}
            <div>
              <label className="block text-xs text-slate-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
              >
                <option value="Harassment">Harassment or Abuse</option>
                <option value="Spam">Spam or Scam</option>
                <option value="Inappropriate Content">Inappropriate Content</option>
                <option value="Community Rule Violation">Community Rule Violation</option>
                <option value="Other">Other (Custom Reason)</option>
              </select>
            </div>
            {category === 'Other' && (
              <div>
                <label className="block text-xs text-slate-300 mb-1">Custom Category</label>
                <input
                  type="text"
                  maxLength={48}
                  required
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Enter a short report category..."
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                />
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-300 mb-1">Details</label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
              />
            </div>
            <button type="submit" className="w-full rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500">
              Submit Report
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
