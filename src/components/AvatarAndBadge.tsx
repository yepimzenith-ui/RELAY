import React, { useState } from 'react';
import {
  Award,
  BadgeCheck,
  Code2,
  Compass,
  Crown,
  Flag,
  MessageSquare,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserMinus,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { Badge, ProfileThemeConfig, PublicUser } from '../types';

export const PRESENCE_COLORS: Record<string, string> = {
  online: 'bg-emerald-500',
  idle: 'bg-amber-500',
  dnd: 'bg-red-500',
  offline: 'bg-slate-500',
};

export const PROFILE_THEMES: Record<string, { bg: string; border: string; accentText: string; defaultPrimary: string; defaultSecondary: string }> = {
  obsidian: {
    bg: 'bg-[#10131C]',
    border: 'border-white/10',
    accentText: 'text-blue-400',
    defaultPrimary: '#10131C',
    defaultSecondary: '#090B10',
  },
  cobalt: {
    bg: 'bg-gradient-to-b from-[#0E172A] to-[#0B101B]',
    border: 'border-blue-500/25',
    accentText: 'text-blue-400',
    defaultPrimary: '#1E3A8A',
    defaultSecondary: '#0B101B',
  },
  emerald: {
    bg: 'bg-gradient-to-b from-[#0A1C17] to-[#0B1115]',
    border: 'border-emerald-500/25',
    accentText: 'text-emerald-400',
    defaultPrimary: '#065F46',
    defaultSecondary: '#0B1115',
  },
  amber: {
    bg: 'bg-gradient-to-b from-[#1D150B] to-[#0E0F14]',
    border: 'border-amber-500/25',
    accentText: 'text-amber-400',
    defaultPrimary: '#92400E',
    defaultSecondary: '#0E0F14',
  },
  aurora: {
    bg: 'bg-gradient-to-b from-[#111827] via-[#0F172A] to-[#0B1220]',
    border: 'border-sky-400/30',
    accentText: 'text-sky-300',
    defaultPrimary: '#0EA5E9',
    defaultSecondary: '#10B981',
  },
  cyberpunk: {
    bg: 'bg-gradient-to-br from-[#190B2E] via-[#0E1226] to-[#061A26]',
    border: 'border-fuchsia-500/35',
    accentText: 'text-fuchsia-300',
    defaultPrimary: '#A855F7',
    defaultSecondary: '#06B6D4',
  },
  crimson: {
    bg: 'bg-gradient-to-b from-[#23090E] to-[#0B0B10]',
    border: 'border-rose-500/35',
    accentText: 'text-rose-400',
    defaultPrimary: '#9F1239',
    defaultSecondary: '#0B0B10',
  },
  sakura: {
    bg: 'bg-gradient-to-b from-[#2A1524] via-[#1B1220] to-[#110D17]',
    border: 'border-pink-400/35',
    accentText: 'text-pink-300',
    defaultPrimary: '#EC4899',
    defaultSecondary: '#F8FAFC',
  },
  custom: {
    bg: 'bg-[#10131C]',
    border: 'border-white/15',
    accentText: 'text-blue-400',
    defaultPrimary: '#3B82F6',
    defaultSecondary: '#8B5CF6',
  },
};

export const AVATAR_DECORATIONS: { id: string; label: string; category: string }[] = [
  { id: 'none', label: 'None', category: 'Minimal' },
  { id: 'minimal-hairline', label: 'Minimal Hairline', category: 'Minimal' },
  { id: 'titanium-frame', label: 'Brushed Titanium', category: 'Minimal' },
  { id: 'pulse-ring', label: 'Cobalt Pulse Ring', category: 'Futuristic' },
  { id: 'orbit', label: 'Animated Orbit', category: 'Futuristic' },
  { id: 'holo-grid', label: 'Holo Conduit', category: 'Futuristic' },
  { id: 'cyber-neon', label: 'Cyberpunk Neon', category: 'Cyberpunk' },
  { id: 'prism', label: 'Emerald Prism', category: 'Abstract' },
  { id: 'sakura-petal', label: 'Sakura Bloom', category: 'Anime' },
  { id: 'solar-flare', label: 'Solar Flare', category: 'Seasonal' },
  { id: 'frost-crystal', label: 'Frost Crystal', category: 'Seasonal' },
  { id: 'crimson-edge', label: 'Crimson Edge', category: 'Elegant' },
];

export function RelayAvatar({
  user,
  size = 'md',
  showPresence = true,
  showDecoration = true,
}: {
  user: PublicUser;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showPresence?: boolean;
  showDecoration?: boolean;
}) {
  const [imgError, setImgError] = useState(false);

  const dims: Record<string, string> = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-20 h-20 text-2xl',
  };

  const presenceDims: Record<string, string> = {
    xs: 'w-2 h-2',
    sm: 'w-2.5 h-2.5',
    md: 'w-3 h-3',
    lg: 'w-3.5 h-3.5',
    xl: 'w-4 h-4',
  };

  const initials = (user.profile?.display_name || user.username || 'R')
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const effectivePresence = user.is_online ? user.status_presence : 'offline';
  const deco = showDecoration ? user.profile?.profile_decoration : 'none';
  const animate = user.profile?.animations_enabled !== 0;

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      {deco === 'minimal-hairline' && (
        <span className="pointer-events-none absolute -inset-1 rounded-full border border-white/40" />
      )}
      {deco === 'pulse-ring' && (
        <span
          className={`pointer-events-none absolute -inset-1 rounded-full border border-blue-400/70 shadow-[0_0_10px_rgba(59,130,246,0.45)] ${
            animate ? 'animate-pulse' : ''
          }`}
        />
      )}
      {deco === 'titanium-frame' && (
        <span className="pointer-events-none absolute -inset-1 rounded-full border-2 border-slate-300/55" />
      )}
      {deco === 'orbit' && (
        <span
          className={`pointer-events-none absolute -inset-1.5 rounded-full border border-dashed border-sky-400/75 ${
            animate ? 'relay-ring-orbit' : ''
          }`}
        />
      )}
      {deco === 'prism' && (
        <span
          className={`pointer-events-none absolute -inset-1 rounded-full border-2 border-emerald-400/65 shadow-[0_0_12px_rgba(16,185,129,0.35)] ${
            animate ? 'relay-ring-orbit' : ''
          }`}
        />
      )}
      {deco === 'cyber-neon' && (
        <span
          className={`pointer-events-none absolute -inset-1 rounded-full border-2 border-fuchsia-400/80 shadow-[0_0_14px_rgba(217,70,239,0.55)] ${
            animate ? 'relay-ring-orbit' : ''
          }`}
          style={{ borderTopColor: '#22D3EE', borderRightColor: '#EC4899' }}
        />
      )}
      {deco === 'sakura-petal' && (
        <span
          className={`pointer-events-none absolute -inset-1 rounded-full border-2 border-pink-300/80 shadow-[0_0_12px_rgba(244,114,182,0.4)] ${
            animate ? 'relay-ring-orbit' : ''
          }`}
          style={{ borderBottomColor: '#FDE047', borderLeftColor: '#F9A8D4' }}
        />
      )}
      {deco === 'solar-flare' && (
        <span
          className={`pointer-events-none absolute -inset-1 rounded-full border-2 border-amber-400/85 shadow-[0_0_14px_rgba(245,158,11,0.5)] ${
            animate ? 'animate-pulse' : ''
          }`}
        />
      )}
      {deco === 'holo-grid' && (
        <span
          className={`pointer-events-none absolute -inset-1.5 rounded-full border-2 border-dotted border-cyan-300/80 ${
            animate ? 'relay-ring-orbit' : ''
          }`}
        />
      )}
      {deco === 'frost-crystal' && (
        <span
          className="pointer-events-none absolute -inset-1 rounded-full border-2 border-sky-200/75 shadow-[0_0_12px_rgba(186,230,253,0.45)]"
        />
      )}
      {deco === 'crimson-edge' && (
        <span
          className="pointer-events-none absolute -inset-1 rounded-full border-2 border-rose-500/80 shadow-[0_0_12px_rgba(244,63,94,0.45)]"
        />
      )}

      <div
        className={`${dims[size]} relative overflow-hidden rounded-full border border-white/10 bg-slate-800 flex items-center justify-center font-display font-semibold text-white select-none`}
        style={{ backgroundColor: !user.profile?.avatar_url || imgError ? user.profile?.accent_color || '#2563EB' : undefined }}
      >
        {user.profile?.avatar_url && !imgError ? (
          <img
            src={user.profile.avatar_url}
            alt={user.profile.display_name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>

      {showPresence && (
        <span
          title={effectivePresence}
          className={`absolute -bottom-0.5 -right-0.5 ${presenceDims[size]} rounded-full ring-2 ring-[#10131C] ${
            PRESENCE_COLORS[effectivePresence] || PRESENCE_COLORS.offline
          }`}
        />
      )}
    </div>
  );
}

export function BadgeGlyph({ iconKey, className = 'w-3.5 h-3.5' }: { iconKey: string; className?: string }) {
  switch (iconKey) {
    case 'crown':
      return <Crown className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'badge-check':
      return <BadgeCheck className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    default:
      return <Award className={className} />;
  }
}

export function BadgeStrip({ badges, max = 4 }: { badges: Badge[]; max?: number }) {
  if (!badges || badges.length === 0) return null;
  const shown = badges.slice(0, max);
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      {shown.map((b) => (
        <span
          key={b.id}
          title={`${b.name}: ${b.description}`}
          className="inline-flex items-center justify-center rounded p-0.5 border border-white/10 bg-white/[0.04]"
          style={{ color: b.color }}
        >
          <BadgeGlyph iconKey={b.icon_key} className="w-3 h-3" />
        </span>
      ))}
    </span>
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(16,19,28,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function ProfileCardSurface({
  user,
  topRightAction,
  actionsRow,
  children,
}: {
  user: PublicUser;
  topRightAction?: React.ReactNode;
  actionsRow?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const theme = PROFILE_THEMES[user.profile?.profile_theme || 'obsidian'] || PROFILE_THEMES.obsidian;
  const tc: ProfileThemeConfig = user.profile?.theme_config || {};
  const animate = user.profile?.animations_enabled !== 0;
  const effect = user.profile?.profile_effect || 'none';
  const layout = tc.cardLayout || 'standard';

  const opacityFrac = (tc.opacity ?? 100) / 100;
  const intensityFrac = (tc.intensity ?? 85) / 100;
  const gradColors = (tc.gradientColors && tc.gradientColors.length >= 2)
    ? tc.gradientColors
    : [tc.primaryColor || theme.defaultPrimary, tc.secondaryColor || theme.defaultSecondary];

  const cardStyle: React.CSSProperties = {};
  if (user.profile?.profile_theme === 'custom' || tc.gradientEnabled || tc.backgroundColor || tc.borderColor || tc.textColor) {
    if (tc.gradientEnabled) {
      const angle = tc.gradientAngle ?? 135;
      const stops = gradColors.map((c) => hexToRgba(c, Math.min(1, opacityFrac * (0.38 + intensityFrac * 0.45)))).join(', ');
      cardStyle.backgroundImage = `linear-gradient(${angle}deg, ${stops})`;
      cardStyle.backgroundColor = tc.backgroundColor || '#0D1018';
    } else if (tc.backgroundColor) {
      cardStyle.backgroundColor = hexToRgba(tc.backgroundColor, opacityFrac);
    }
    if (tc.borderColor) {
      cardStyle.borderColor = tc.borderColor;
    }
    if (tc.textColor) {
      cardStyle.color = tc.textColor;
    }
  }

  if (tc.glowEffect === 'soft') {
    cardStyle.boxShadow = `0 0 28px ${hexToRgba(tc.accentColor || user.profile?.accent_color || '#3B82F6', 0.25)}`;
  } else if (tc.glowEffect === 'neon') {
    cardStyle.boxShadow = `0 0 24px ${hexToRgba(tc.primaryColor || user.profile?.accent_color || '#3B82F6', 0.48)}, inset 0 0 14px ${hexToRgba(tc.secondaryColor || '#06B6D4', 0.2)}`;
  } else if (tc.glowEffect === 'prism') {
    cardStyle.boxShadow = `0 0 32px ${hexToRgba(tc.accentColor || '#10B981', 0.35)}`;
  }

  if (tc.borderEffect === 'glow') {
    cardStyle.borderWidth = '2px';
    cardStyle.borderColor = tc.borderColor || tc.accentColor || user.profile?.accent_color || '#3B82F6';
  } else if (tc.borderEffect === 'solid' && tc.borderColor) {
    cardStyle.borderWidth = '2px';
  }

  const patternClass =
    tc.patternEffect === 'dots'
      ? 'relay-pattern-dots'
      : tc.patternEffect === 'grid'
      ? 'relay-pattern-grid'
      : tc.patternEffect === 'diagonal'
      ? 'relay-pattern-diagonal'
      : '';

  const bannerOverlayClass =
    tc.bannerOverlay === 'cobalt'
      ? 'bg-gradient-to-t from-[#090B10] via-blue-900/35 to-blue-500/15'
      : tc.bannerOverlay === 'crimson'
      ? 'bg-gradient-to-t from-[#090B10] via-rose-950/40 to-rose-500/15'
      : tc.bannerOverlay === 'aurora'
      ? 'bg-gradient-to-tr from-[#090B10] via-emerald-900/30 to-sky-500/20'
      : tc.bannerOverlay === 'dark'
      ? 'bg-gradient-to-t from-black/85 via-black/45 to-black/15'
      : 'bg-gradient-to-t from-black/70 via-black/20 to-transparent';

  return (
    <div
      style={cardStyle}
      className={`relative overflow-hidden rounded-xl border ${theme.border} ${
        !cardStyle.backgroundImage && !cardStyle.backgroundColor ? theme.bg : ''
      } shadow-2xl transition-all`}
    >
      {patternClass && <div className={`pointer-events-none absolute inset-0 ${patternClass}`} />}

      {/* Visual Effects */}
      {effect === 'aurora-drift' && (
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-tr from-blue-500/15 via-transparent to-emerald-400/15 ${
            animate ? 'relay-effect-drift' : ''
          }`}
        />
      )}
      {effect === 'grid-shimmer' && (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.2),transparent_55%)]" />
      )}
      {effect === 'starfield' && (
        <div className="pointer-events-none absolute inset-0 relay-pattern-dots opacity-80" />
      )}
      {effect === 'neon-scan' && (
        <div
          className={`pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-fuchsia-400/20 to-transparent ${
            animate ? 'relay-effect-scan' : ''
          }`}
        />
      )}
      {effect === 'sakura-drift' && (
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-br from-pink-400/15 via-transparent to-rose-300/15 ${
            animate ? 'relay-effect-drift' : ''
          }`}
        />
      )}
      {effect === 'ember-glow' && (
        <div
          className={`pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,rgba(249,115,22,0.22),transparent_60%)] ${
            animate ? 'relay-effect-ember' : ''
          }`}
        />
      )}

      {/* Banner */}
      <div className={`relative w-full bg-slate-900 overflow-hidden ${layout === 'compact' ? 'h-20' : 'h-28'}`}>
        {user.profile?.banner_url ? (
          <img
            src={user.profile.banner_url}
            alt="Profile banner"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            className="h-full w-full"
            style={{
              background: tc.gradientEnabled
                ? `linear-gradient(${tc.gradientAngle ?? 135}deg, ${gradColors.join(', ')})`
                : tc.primaryColor || user.profile?.accent_color || '#1E3A8A',
            }}
          />
        )}
        <div className={`absolute inset-0 ${bannerOverlayClass}`} />
        {topRightAction}
      </div>

      {/* Body */}
      <div className={`relative ${layout === 'compact' ? 'px-5 pb-4' : 'px-6 pb-6'}`}>
        <div
          className={`-mt-10 flex items-end gap-4 ${
            layout === 'centered' ? 'flex-col items-center text-center' : 'justify-between'
          }`}
        >
          <RelayAvatar user={user} size={layout === 'compact' ? 'lg' : 'xl'} />
          {actionsRow}
        </div>

        <div className={`mt-3 ${layout === 'centered' ? 'text-center' : ''}`}>
          <div className={`flex flex-wrap items-center gap-2 ${layout === 'centered' ? 'justify-center' : ''}`}>
            <h3 className="text-xl font-bold" style={{ color: tc.textColor || '#FFFFFF' }}>
              {user.profile?.display_name || user.username}
            </h3>
            <BadgeStrip badges={user.badges} max={6} />
          </div>
          <div
            className={`mt-0.5 flex flex-wrap items-center gap-2 text-xs opacity-75 ${
              layout === 'centered' ? 'justify-center' : ''
            }`}
          >
            <span>@{user.username}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{user.role === 'owner' ? 'Platform Owner' : user.role}</span>
          </div>
          {user.profile?.custom_status && (
            <div className="mt-2">
              <span
                className={
                  tc.statusStyle === 'pill'
                    ? 'inline-block rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs'
                    : tc.statusStyle === 'accent'
                    ? 'inline-block rounded-lg px-2.5 py-1 text-xs font-medium'
                    : 'text-sm opacity-90'
                }
                style={
                  tc.statusStyle === 'accent'
                    ? { backgroundColor: hexToRgba(tc.accentColor || user.profile.accent_color || '#3B82F6', 0.22) }
                    : undefined
                }
              >
                {user.profile.custom_status}
              </span>
            </div>
          )}
        </div>

        {children}
      </div>
    </div>
  );
}

export function UserProfileModal({
  user,
  currentUserId,
  isFriend,
  isBlocked,
  mutualCommunities,
  onClose,
  onStartDm,
  onAddFriend,
  onRemoveFriend,
  onToggleBlock,
  onReport,
  canModerate,
  onOpenModUser,
}: {
  user: PublicUser;
  currentUserId: number;
  isFriend: boolean;
  isBlocked: boolean;
  mutualCommunities: { id: number; name: string; icon_url: string }[];
  onClose: () => void;
  onStartDm: (userId: number) => void;
  onAddFriend: (userId: number) => void;
  onRemoveFriend: (userId: number) => void;
  onToggleBlock: (userId: number, block: boolean) => void;
  onReport: (userId: number) => void;
  canModerate: boolean;
  onOpenModUser?: (userId: number) => void;
}) {
  const isSelf = user.id === currentUserId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <ProfileCardSurface
          user={user}
          topRightAction={
            <button
              onClick={onClose}
              aria-label="Close profile"
              className="absolute top-3 right-3 rounded-lg bg-black/50 p-1.5 text-slate-200 hover:bg-black/80 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          }
          actionsRow={
            !isSelf ? (
              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => onStartDm(user.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message
                </button>
                {isFriend ? (
                  <button
                    onClick={() => onRemoveFriend(user.id)}
                    title="Remove friend"
                    className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 transition-colors"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => onAddFriend(user.id)}
                    title="Send friend request"
                    className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : undefined
          }
        >
          {user.profile?.bio && (
            <div className="mt-4 border-t border-white/10 pt-4">
              <p className="text-xs font-medium opacity-70 mb-1">About</p>
              <p className="text-sm leading-relaxed whitespace-pre-wrap opacity-90">{user.profile.bio}</p>
            </div>
          )}

          {user.badges && user.badges.length > 0 && (
            <div className="mt-4 border-t border-white/10 pt-4">
              <p className="text-xs font-medium opacity-70 mb-2">Badges</p>
              <div className="grid grid-cols-1 gap-1.5">
                {user.badges.map((b) => (
                  <div key={b.id} className="flex items-center gap-2.5 text-xs">
                    <span className="inline-flex items-center justify-center rounded p-1 bg-white/5" style={{ color: b.color }}>
                      <BadgeGlyph iconKey={b.icon_key} className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-medium">{b.name}</span>
                    <span aria-hidden="true" className="opacity-40">—</span>
                    <span className="opacity-75 truncate">{b.description}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mutualCommunities.length > 0 && !isSelf && (
            <div className="mt-4 border-t border-white/10 pt-4">
              <p className="text-xs font-medium opacity-70 mb-1.5">Mutual Communities</p>
              <div className="flex flex-wrap gap-2 text-xs opacity-90">
                {mutualCommunities.map((c) => (
                  <span key={c.id}>{c.name}</span>
                ))}
              </div>
            </div>
          )}

          {!isSelf && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => onToggleBlock(user.id, !isBlocked)}
                  className="opacity-75 hover:opacity-100 hover:text-amber-400 transition-colors"
                >
                  {isBlocked ? 'Unblock User' : 'Block User'}
                </button>
                <button
                  onClick={() => onReport(user.id)}
                  className="inline-flex items-center gap-1 opacity-75 hover:opacity-100 hover:text-red-400 transition-colors"
                >
                  <Flag className="w-3 h-3" />
                  Report Account
                </button>
              </div>
              {canModerate && onOpenModUser && user.role !== 'owner' && (
                <button
                  onClick={() => onOpenModUser(user.id)}
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Moderate
                </button>
              )}
            </div>
          )}
        </ProfileCardSurface>
      </div>
    </div>
  );
}
