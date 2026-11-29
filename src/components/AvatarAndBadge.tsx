import React, { useEffect, useState } from 'react';
import {
  Award,
  BadgeCheck,
  Code2,
  Compass,
  Crown,
  Flag,
  MessageSquare,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserMinus,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { Badge, ProfileThemeConfig, PublicUser, ReportButtonConfig } from '../types';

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

  useEffect(() => {
    setImgError(false);
  }, [user.profile?.avatar_url]);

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
  const remaining = badges.slice(max);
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
      {remaining.length > 0 && (
        <span
          title={remaining.map((b) => b.name).join(', ')}
          className="inline-flex items-center justify-center rounded px-1 py-0.5 border border-white/10 bg-white/[0.05] font-mono text-[10px] leading-none text-slate-300"
        >
          +{remaining.length}
        </span>
      )}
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

export function ReportActionButton({
  config,
  onClick,
  compact = false,
}: {
  config?: ReportButtonConfig;
  onClick?: () => void;
  compact?: boolean;
}) {
  const variant = config?.variant || 'outlined';
  const color = config?.color && /^#[0-9a-fA-F]{6}$/.test(config.color) ? config.color : '#EF4444';
  const label = (config?.label || '').trim() || 'Report Account';
  const showIcon = config?.showIcon !== false;

  const style: React.CSSProperties =
    variant === 'solid'
      ? { backgroundColor: color, borderColor: color, color: '#FFFFFF' }
      : variant === 'soft'
      ? { backgroundColor: hexToRgba(color, 0.18), borderColor: hexToRgba(color, 0.45), color }
      : variant === 'minimal'
      ? { color }
      : { backgroundColor: hexToRgba(color, 0.08), borderColor: hexToRgba(color, 0.5), color };

  return (
    <button
      type="button"
      onClick={onClick}
      style={style}
      className={`inline-flex items-center gap-1.5 font-medium transition-all whitespace-nowrap shrink-0 ${
        variant === 'minimal'
          ? 'px-1.5 py-1 text-xs hover:opacity-85'
          : compact
          ? 'rounded-lg border px-2.5 py-1.5 text-xs hover:brightness-110'
          : 'rounded-lg border px-3 py-1.5 text-xs hover:brightness-110'
      }`}
    >
      {showIcon && <Flag className="w-3.5 h-3.5 shrink-0" />}
      <span>{label}</span>
    </button>
  );
}

export function ProfileCardSurface({
  user,
  topRightAction,
  actionsRow,
  scrollableBody = false,
  footerContent,
  children,
}: {
  user: PublicUser;
  topRightAction?: React.ReactNode;
  actionsRow?: React.ReactNode;
  scrollableBody?: boolean;
  footerContent?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const [bannerError, setBannerError] = useState(false);

  useEffect(() => {
    setBannerError(false);
  }, [user.profile?.banner_url]);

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
        {user.profile?.banner_url && !bannerError ? (
          <img
            src={user.profile.banner_url}
            alt="Profile banner"
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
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

        {children && (
          <div className={scrollableBody ? 'mt-3 max-h-[38vh] overflow-y-auto pr-1' : ''}>
            {children}
          </div>
        )}

        {footerContent}
      </div>
    </div>
  );
}

const REPORT_COLOR_PRESETS = [
  { label: 'Crimson', hex: '#EF4444' },
  { label: 'Rose', hex: '#F43F5E' },
  { label: 'Amber', hex: '#F59E0B' },
  { label: 'Cobalt', hex: '#3B82F6' },
  { label: 'Slate', hex: '#94A3B8' },
];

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
  onEditLook,
  onEditProfile,
  reportButtonConfig,
  onSaveReportButtonConfig,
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
  onEditLook?: () => void;
  onEditProfile?: () => void;
  reportButtonConfig?: ReportButtonConfig;
  onSaveReportButtonConfig?: (cfg: ReportButtonConfig) => Promise<void>;
}) {
  const isSelf = user.id === currentUserId;
  const [selectedBadgeId, setSelectedBadgeId] = useState<number | null>(null);
  const [showAllBadgesModal, setShowAllBadgesModal] = useState(false);
  const [customizingReport, setCustomizingReport] = useState(false);
  const [savingReportCfg, setSavingReportCfg] = useState(false);
  const [draftReportCfg, setDraftReportCfg] = useState<ReportButtonConfig>({
    variant: reportButtonConfig?.variant || 'outlined',
    color: reportButtonConfig?.color || '#EF4444',
    label: reportButtonConfig?.label || 'Report Account',
    placement: reportButtonConfig?.placement || 'footer',
    showIcon: reportButtonConfig?.showIcon !== false,
  });

  useEffect(() => {
    setSelectedBadgeId(null);
    setShowAllBadgesModal(false);
  }, [user.id]);

  useEffect(() => {
    setDraftReportCfg({
      variant: reportButtonConfig?.variant || 'outlined',
      color: reportButtonConfig?.color || '#EF4444',
      label: reportButtonConfig?.label || 'Report Account',
      placement: reportButtonConfig?.placement || 'footer',
      showIcon: reportButtonConfig?.showIcon !== false,
    });
  }, [reportButtonConfig]);

  const activeReportCfg = customizingReport ? draftReportCfg : (reportButtonConfig || draftReportCfg);
  const placement = activeReportCfg.placement || 'footer';
  const badges = user.badges || [];
  const activeBadge = badges.find((b) => b.id === selectedBadgeId) || null;

  const handleSaveReportStyle = async () => {
    if (!onSaveReportButtonConfig) return;
    setSavingReportCfg(true);
    try {
      await onSaveReportButtonConfig({
        variant: draftReportCfg.variant || 'outlined',
        color: draftReportCfg.color || '#EF4444',
        label: (draftReportCfg.label || '').trim() || 'Report Account',
        placement: draftReportCfg.placement || 'footer',
        showIcon: draftReportCfg.showIcon !== false,
      });
      setCustomizingReport(false);
    } finally {
      setSavingReportCfg(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-md max-h-[92vh]" onClick={(e) => e.stopPropagation()}>
        <ProfileCardSurface
          user={user}
          scrollableBody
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
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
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
                {(placement === 'header' || placement === 'both') && (
                  <ReportActionButton config={activeReportCfg} onClick={() => onReport(user.id)} compact />
                )}
              </div>
            ) : (onEditLook || onEditProfile) ? (
              <div className="flex items-center gap-2 pt-2">
                {onEditLook && (
                  <button
                    onClick={onEditLook}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Customize Look
                  </button>
                )}
                {onEditProfile && (
                  <button
                    onClick={onEditProfile}
                    title="Account Settings"
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 transition-colors"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : undefined
          }
          footerContent={
            !isSelf ? (
              <div className="mt-4 border-t border-white/10 pt-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onToggleBlock(user.id, !isBlocked)}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-slate-200 hover:border-amber-400/40 hover:text-amber-300 transition-colors"
                    >
                      {isBlocked ? 'Unblock User' : 'Block User'}
                    </button>
                    {canModerate && onOpenModUser && user.role !== 'owner' && (
                      <button
                        onClick={() => onOpenModUser(user.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-blue-300 hover:bg-blue-500/20 transition-colors"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Moderate
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(placement === 'footer' || placement === 'both') && (
                      <ReportActionButton config={activeReportCfg} onClick={() => onReport(user.id)} />
                    )}
                    {onSaveReportButtonConfig && (
                      <button
                        type="button"
                        onClick={() => setCustomizingReport((v) => !v)}
                        title="Customise Report Button"
                        className={`rounded-lg border p-1.5 transition-colors ${
                          customizingReport
                            ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {customizingReport && onSaveReportButtonConfig && (
                  <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">Customise Report Button</span>
                      <ReportActionButton config={draftReportCfg} compact />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Style</label>
                        <select
                          value={draftReportCfg.variant || 'outlined'}
                          onChange={(e) => setDraftReportCfg({ ...draftReportCfg, variant: e.target.value as any })}
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                        >
                          <option value="outlined">Outlined</option>
                          <option value="soft">Soft Tint</option>
                          <option value="solid">Solid Fill</option>
                          <option value="minimal">Minimal</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Position</label>
                        <select
                          value={draftReportCfg.placement || 'footer'}
                          onChange={(e) => setDraftReportCfg({ ...draftReportCfg, placement: e.target.value as any })}
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                        >
                          <option value="footer">Bottom Bar (Always Visible)</option>
                          <option value="header">Top Actions Row</option>
                          <option value="both">Both Top & Bottom</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 items-end">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Button Label</label>
                        <input
                          type="text"
                          maxLength={24}
                          value={draftReportCfg.label ?? 'Report Account'}
                          onChange={(e) => setDraftReportCfg({ ...draftReportCfg, label: e.target.value })}
                          placeholder="Report Account"
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                        />
                      </div>
                      <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer">
                        <span>Show Flag Icon</span>
                        <input
                          type="checkbox"
                          checked={draftReportCfg.showIcon !== false}
                          onChange={(e) => setDraftReportCfg({ ...draftReportCfg, showIcon: e.target.checked })}
                          className="accent-blue-500"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        {REPORT_COLOR_PRESETS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setDraftReportCfg({ ...draftReportCfg, color: c.hex })}
                            title={c.label}
                            className={`h-5 w-5 rounded-full border transition-transform ${
                              (draftReportCfg.color || '#EF4444').toLowerCase() === c.hex.toLowerCase()
                                ? 'border-white scale-110'
                                : 'border-white/20 opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={draftReportCfg.color || '#EF4444'}
                          onChange={(e) => setDraftReportCfg({ ...draftReportCfg, color: e.target.value })}
                          title="Custom colour"
                          className="h-5 w-6 rounded border border-white/10 bg-transparent cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCustomizingReport(false)}
                          className="rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingReportCfg}
                          onClick={handleSaveReportStyle}
                          className="rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                        >
                          {savingReportCfg ? 'Saving...' : 'Save Style'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : undefined
          }
        >
          {user.profile?.bio && (
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs font-medium opacity-70 mb-1">About</p>
              <p className="text-sm leading-relaxed whitespace-pre-wrap opacity-90">{user.profile.bio}</p>
            </div>
          )}

          {badges.length > 0 && (
            <div className="border-t border-white/10 pt-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium opacity-75">
                  Badges <span className="font-mono opacity-70">({badges.length})</span>
                </p>
                {badges.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllBadgesModal((v) => !v)}
                    className="text-[11px] text-blue-400 hover:underline"
                  >
                    {showAllBadgesModal ? 'Compact grid' : 'View details'}
                  </button>
                )}
              </div>

              {showAllBadgesModal ? (
                <div className="grid grid-cols-1 gap-1.5">
                  {badges.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs"
                    >
                      <span
                        className="inline-flex items-center justify-center rounded p-1 shrink-0"
                        style={{ color: b.color, backgroundColor: hexToRgba(b.color, 0.14) }}
                      >
                        <BadgeGlyph iconKey={b.icon_key} className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium leading-tight">{b.name}</div>
                        <div className="text-[11px] opacity-75 truncate">{b.description}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    {badges.map((b) => {
                      const selected = selectedBadgeId === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBadgeId(selected ? null : b.id)}
                          title={`${b.name}: ${b.description}`}
                          style={{
                            borderColor: selected ? b.color : hexToRgba(b.color, 0.3),
                            backgroundColor: selected ? hexToRgba(b.color, 0.16) : hexToRgba(b.color, 0.07),
                          }}
                          className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors hover:brightness-110 min-w-0"
                        >
                          <span className="shrink-0" style={{ color: b.color }}>
                            <BadgeGlyph iconKey={b.icon_key} className="w-3.5 h-3.5" />
                          </span>
                          <span className="font-medium truncate">{b.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  {activeBadge && (
                    <div className="mt-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-[11px] leading-relaxed">
                      <span className="font-semibold" style={{ color: activeBadge.color }}>
                        {activeBadge.name}:
                      </span>{' '}
                      <span className="opacity-85">{activeBadge.description}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {mutualCommunities.length > 0 && !isSelf && (
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs font-medium opacity-70 mb-1.5">Mutual Communities</p>
              <div className="flex flex-wrap gap-1.5 text-xs opacity-90">
                {mutualCommunities.map((c) => (
                  <span key={c.id} className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px]">
                    {c.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </ProfileCardSurface>
      </div>
    </div>
  );
}
