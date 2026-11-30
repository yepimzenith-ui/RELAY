import React, { useEffect, useState } from 'react';
import {
  Award,
  BadgeCheck,
  Ban,
  Check,
  Code2,
  Compass,
  Crown,
  Eye,
  EyeOff,
  Flag,
  Lock,
  MessageSquare,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  Badge,
  BlockButtonConfig,
  ProfileThemeConfig,
  PublicUser,
  ReportButtonConfig,
  ViewerAccessInfo,
  ViewerBlockSettings,
  ViewerUserOverride,
} from '../types';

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

export function BlockActionButton({
  config,
  isBlocked,
  onClick,
  disabled = false,
  compact = false,
}: {
  config?: BlockButtonConfig | null;
  isBlocked: boolean;
  onClick?: () => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const variant = config?.variant || 'outlined';
  const color = config?.color && /^#[0-9a-fA-F]{6}$/.test(config.color) ? config.color : '#F59E0B';
  const blockLabel = (config?.label || '').trim() || 'Block';
  const unblockLabel = (config?.unblockLabel || '').trim() || 'Unblock';
  const activeLabel = isBlocked ? unblockLabel : blockLabel;
  const showIcon = config?.showIcon !== false;

  const style: React.CSSProperties =
    variant === 'solid'
      ? { backgroundColor: color, borderColor: color, color: '#FFFFFF' }
      : variant === 'soft'
      ? {
          backgroundColor: hexToRgba(color, isBlocked ? 0.28 : 0.18),
          borderColor: hexToRgba(color, isBlocked ? 0.65 : 0.45),
          color,
        }
      : variant === 'minimal'
      ? { color }
      : {
          backgroundColor: hexToRgba(color, isBlocked ? 0.2 : 0.08),
          borderColor: hexToRgba(color, isBlocked ? 0.7 : 0.45),
          color,
        };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={style}
      className={`inline-flex items-center gap-1.5 font-medium transition-all whitespace-nowrap shrink-0 disabled:opacity-50 ${
        variant === 'minimal'
          ? 'px-1.5 py-1 text-xs hover:opacity-85'
          : compact
          ? 'rounded-lg border px-2.5 py-1.5 text-xs hover:brightness-110'
          : 'rounded-lg border px-3 py-1.5 text-xs hover:brightness-110'
      }`}
    >
      {showIcon && <Ban className="w-3.5 h-3.5 shrink-0" />}
      <span>{activeLabel}</span>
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

const BLOCK_COLOR_PRESETS = [
  { label: 'Amber', hex: '#F59E0B' },
  { label: 'Crimson', hex: '#EF4444' },
  { label: 'Rose', hex: '#F43F5E' },
  { label: 'Indigo', hex: '#6366F1' },
  { label: 'Slate', hex: '#94A3B8' },
];

const PREVIEW_THEME_OPTIONS: { id: NonNullable<ViewerUserOverride['customTheme']>; label: string }[] = [
  { id: 'default', label: 'Keep their theme' },
  { id: 'obsidian', label: 'Obsidian' },
  { id: 'cobalt', label: 'Cobalt' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'amber', label: 'Amber' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'cyberpunk', label: 'Cyberpunk' },
  { id: 'crimson', label: 'Crimson' },
  { id: 'sakura', label: 'Sakura' },
];

const PREVIEW_EFFECT_OPTIONS: { id: NonNullable<ViewerUserOverride['customEffect']>; label: string }[] = [
  { id: 'default', label: 'Keep their effect' },
  { id: 'none', label: 'None' },
  { id: 'aurora-drift', label: 'Aurora Drift' },
  { id: 'starfield', label: 'Starfield' },
  { id: 'grid-shimmer', label: 'Grid Shimmer' },
  { id: 'neon-scan', label: 'Neon Scan' },
  { id: 'sakura-drift', label: 'Sakura Drift' },
  { id: 'ember-glow', label: 'Ember Glow' },
];

const PREVIEW_ACCENT_PRESETS = ['#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#EF4444'];

export function hasActiveVisualPreviewOverride(ov?: ViewerUserOverride | null): boolean {
  if (!ov) return false;
  return Boolean(
    ov.hideCustomLook ||
      ov.previewAsBlocked ||
      ov.customDisplayName ||
      ov.customStatus ||
      (ov.customTheme && ov.customTheme !== 'default') ||
      ov.customAccentColor ||
      (ov.customDecoration && ov.customDecoration !== 'default') ||
      (ov.customEffect && ov.customEffect !== 'default') ||
      (ov.customCardLayout && ov.customCardLayout !== 'default') ||
      ov.hideBio ||
      ov.hideBadges ||
      ov.hideBanner
  );
}

export function applyViewerUserOverride(
  user: PublicUser,
  override?: ViewerUserOverride | null,
  isBlocked = false,
  blockSettings?: ViewerBlockSettings
): PublicUser {
  if (!override && !isBlocked) return user;
  if (override?.previewAsBlocked) {
    return {
      ...user,
      badges: [],
      profile_restricted: true,
      restriction_reason: 'Only-for-you preview: viewing this profile as blocked/restricted.',
      profile: {
        ...user.profile,
        display_name: override.customDisplayName || user.profile.display_name,
        bio: '',
        custom_status: '',
        banner_url: '',
        accent_color: '#3B82F6',
        profile_theme: 'obsidian',
        profile_decoration: 'none',
        profile_effect: 'none',
        theme_config: {},
      },
    };
  }

  const shouldHideTheme =
    Boolean(override?.hideCustomLook) ||
    ((isBlocked || Boolean(override?.muteUser)) && blockSettings?.defaultHideBlockedTheme !== false);

  const baseThemeConfig: ProfileThemeConfig = shouldHideTheme ? {} : { ...(user.profile?.theme_config || {}) };
  if (override?.customAccentColor) {
    baseThemeConfig.accentColor = override.customAccentColor;
    baseThemeConfig.primaryColor = override.customAccentColor;
  }
  if (override?.customCardLayout && override.customCardLayout !== 'default') {
    baseThemeConfig.cardLayout = override.customCardLayout;
  }
  if (override?.customTheme && override.customTheme !== 'default') {
    // Let the selected built-in theme take precedence cleanly
    delete baseThemeConfig.backgroundColor;
    delete baseThemeConfig.gradientEnabled;
    delete baseThemeConfig.gradientColors;
    delete baseThemeConfig.textColor;
    delete baseThemeConfig.borderColor;
  }

  return {
    ...user,
    badges: override?.hideBadges ? [] : user.badges,
    profile: {
      ...user.profile,
      display_name: override?.customDisplayName?.trim() || user.profile.display_name,
      custom_status: override?.customStatus !== undefined && override.customStatus !== ''
        ? override.customStatus
        : user.profile.custom_status,
      bio: override?.hideBio ? '' : user.profile.bio,
      banner_url: override?.hideBanner || shouldHideTheme ? '' : user.profile.banner_url,
      accent_color: override?.customAccentColor || (shouldHideTheme ? '#3B82F6' : user.profile.accent_color),
      profile_theme:
        override?.customTheme && override.customTheme !== 'default'
          ? override.customTheme
          : shouldHideTheme
          ? 'obsidian'
          : user.profile.profile_theme,
      profile_decoration:
        override?.customDecoration && override.customDecoration !== 'default'
          ? override.customDecoration
          : shouldHideTheme
          ? 'none'
          : user.profile.profile_decoration,
      profile_effect:
        override?.customEffect && override.customEffect !== 'default'
          ? override.customEffect
          : shouldHideTheme
          ? 'none'
          : user.profile.profile_effect,
      theme_config: baseThemeConfig,
    },
  };
}

export function UserProfileModal({
  user,
  currentUserId,
  isFriend,
  isBlocked,
  mutualCommunities,
  viewerAccess,
  viewerOverride,
  blockSettings,
  onClose,
  onStartDm,
  onAddFriend,
  onRemoveFriend,
  onAcceptFriendRequest,
  onToggleBlock,
  onSaveViewerOverride,
  onReport,
  canModerate,
  onOpenModUser,
  onEditLook,
  onEditProfile,
  onOpenPrivacySettings,
  reportButtonConfig,
  onSaveReportButtonConfig,
  blockButtonConfig,
  onSaveBlockButtonConfig,
}: {
  user: PublicUser;
  currentUserId: number;
  isFriend: boolean;
  isBlocked: boolean;
  mutualCommunities: { id: number; name: string; icon_url: string }[];
  viewerAccess?: ViewerAccessInfo;
  viewerOverride?: ViewerUserOverride;
  blockSettings?: ViewerBlockSettings;
  onClose: () => void;
  onStartDm: (userId: number) => Promise<void> | void;
  onAddFriend: (userId: number) => Promise<void> | void;
  onRemoveFriend: (userId: number) => Promise<void> | void;
  onAcceptFriendRequest?: (requestId: number, userId: number) => Promise<void> | void;
  onToggleBlock: (userId: number, block: boolean) => Promise<void> | void;
  onSaveViewerOverride?: (targetUserId: number, override: ViewerUserOverride) => Promise<void>;
  onReport: (userId: number) => void;
  canModerate: boolean;
  onOpenModUser?: (userId: number) => void;
  onEditLook?: () => void;
  onEditProfile?: () => void;
  onOpenPrivacySettings?: () => void;
  reportButtonConfig?: ReportButtonConfig;
  onSaveReportButtonConfig?: (cfg: ReportButtonConfig) => Promise<void>;
  blockButtonConfig?: BlockButtonConfig;
  onSaveBlockButtonConfig?: (cfg: BlockButtonConfig | null, scope: 'global' | 'user', targetUserId: number) => Promise<void>;
}) {
  const isSelf = user.id === currentUserId;
  const [selectedBadgeId, setSelectedBadgeId] = useState<number | null>(null);
  const [showAllBadgesModal, setShowAllBadgesModal] = useState(false);
  const [customizingReport, setCustomizingReport] = useState(false);
  const [savingReportCfg, setSavingReportCfg] = useState(false);
  const [customizingBlock, setCustomizingBlock] = useState(false);
  const [savingBlockCfg, setSavingBlockCfg] = useState(false);
  const [blockCfgScope, setBlockCfgScope] = useState<'user' | 'global'>('user');
  const [showBlockPanel, setShowBlockPanel] = useState(false);
  const [viewPanelTab, setViewPanelTab] = useState<'preview' | 'block'>('preview');
  const [actionBusy, setActionBusy] = useState(false);
  const [savingOverride, setSavingOverride] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const makeOverrideState = (ov?: ViewerUserOverride): ViewerUserOverride => ({
    hideCustomLook: Boolean(ov?.hideCustomLook),
    muteUser: Boolean(ov?.muteUser),
    previewAsBlocked: Boolean(ov?.previewAsBlocked),
    customNote: ov?.customNote || '',
    blockButton: ov?.blockButton || undefined,
    customDisplayName: ov?.customDisplayName || '',
    customStatus: ov?.customStatus || '',
    customTheme: ov?.customTheme || 'default',
    customAccentColor: ov?.customAccentColor || '',
    customDecoration: ov?.customDecoration || 'default',
    customEffect: ov?.customEffect || 'default',
    customCardLayout: ov?.customCardLayout || 'default',
    hideBio: Boolean(ov?.hideBio),
    hideBadges: Boolean(ov?.hideBadges),
    hideBanner: Boolean(ov?.hideBanner),
  });

  const [overrideDraft, setOverrideDraft] = useState<ViewerUserOverride>(() => makeOverrideState(viewerOverride));

  const [draftReportCfg, setDraftReportCfg] = useState<ReportButtonConfig>({
    variant: reportButtonConfig?.variant || 'outlined',
    color: reportButtonConfig?.color || '#EF4444',
    label: reportButtonConfig?.label || 'Report Account',
    placement: reportButtonConfig?.placement || 'footer',
    showIcon: reportButtonConfig?.showIcon !== false,
  });

  const resolvedBlockBase = viewerOverride?.blockButton || blockButtonConfig;
  const [draftBlockCfg, setDraftBlockCfg] = useState<BlockButtonConfig>({
    variant: resolvedBlockBase?.variant || 'outlined',
    color: resolvedBlockBase?.color || '#F59E0B',
    label: resolvedBlockBase?.label || 'Block',
    unblockLabel: resolvedBlockBase?.unblockLabel || 'Unblock',
    placement: resolvedBlockBase?.placement || 'footer',
    showIcon: resolvedBlockBase?.showIcon !== false,
  });

  useEffect(() => {
    setSelectedBadgeId(null);
    setShowAllBadgesModal(false);
    setActionFeedback(null);
    setShowBlockPanel(false);
    setViewPanelTab('preview');
    setCustomizingBlock(false);
    setCustomizingReport(false);
    setBlockCfgScope('user');
  }, [user.id]);

  useEffect(() => {
    setOverrideDraft(makeOverrideState(viewerOverride));
  }, [user.id, viewerOverride]);

  useEffect(() => {
    setDraftReportCfg({
      variant: reportButtonConfig?.variant || 'outlined',
      color: reportButtonConfig?.color || '#EF4444',
      label: reportButtonConfig?.label || 'Report Account',
      placement: reportButtonConfig?.placement || 'footer',
      showIcon: reportButtonConfig?.showIcon !== false,
    });
  }, [reportButtonConfig]);

  useEffect(() => {
    const base = viewerOverride?.blockButton || blockButtonConfig;
    setDraftBlockCfg({
      variant: base?.variant || 'outlined',
      color: base?.color || '#F59E0B',
      label: base?.label || 'Block',
      unblockLabel: base?.unblockLabel || 'Unblock',
      placement: base?.placement || 'footer',
      showIcon: base?.showIcon !== false,
    });
  }, [user.id, viewerOverride?.blockButton, blockButtonConfig]);

  const activeReportCfg = customizingReport ? draftReportCfg : (reportButtonConfig || draftReportCfg);
  const placement = activeReportCfg.placement || 'footer';

  const activeBlockCfg = customizingBlock ? draftBlockCfg : (viewerOverride?.blockButton || blockButtonConfig || draftBlockCfg);
  const blockPlacement = activeBlockCfg.placement || 'footer';

  const isPreviewingBlocked = !isSelf && Boolean(overrideDraft.previewAsBlocked);
  const displayedUser: PublicUser = isSelf
    ? user
    : applyViewerUserOverride(user, overrideDraft, isBlocked, blockSettings);

  const badges = displayedUser.badges || [];
  const activeBadge = badges.find((b) => b.id === selectedBadgeId) || null;
  const displayedMutuals = isPreviewingBlocked ? [] : mutualCommunities;

  const runAction = async (fn: () => Promise<void> | void, successMsg?: string) => {
    setActionBusy(true);
    setActionFeedback(null);
    try {
      await fn();
      if (successMsg) setActionFeedback({ type: 'ok', text: successMsg });
    } catch (err: any) {
      setActionFeedback({ type: 'err', text: err?.message || 'Action could not be completed.' });
    } finally {
      setActionBusy(false);
    }
  };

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
      setActionFeedback({ type: 'ok', text: 'Report button style saved.' });
    } catch (err: any) {
      setActionFeedback({ type: 'err', text: err?.message || 'Could not save report button style.' });
    } finally {
      setSavingReportCfg(false);
    }
  };

  const handleSaveBlockStyle = async () => {
    if (!onSaveBlockButtonConfig) return;
    setSavingBlockCfg(true);
    setActionFeedback(null);
    try {
      await onSaveBlockButtonConfig(
        {
          variant: draftBlockCfg.variant || 'outlined',
          color: draftBlockCfg.color || '#F59E0B',
          label: (draftBlockCfg.label || '').trim() || 'Block',
          unblockLabel: (draftBlockCfg.unblockLabel || '').trim() || 'Unblock',
          placement: draftBlockCfg.placement || 'footer',
          showIcon: draftBlockCfg.showIcon !== false,
        },
        blockCfgScope,
        user.id
      );
      setCustomizingBlock(false);
      setActionFeedback({
        type: 'ok',
        text:
          blockCfgScope === 'user'
            ? `Block button style saved only for @${user.username} on your side.`
            : 'Default block button style saved for all profiles on your side.',
      });
    } catch (err: any) {
      setActionFeedback({ type: 'err', text: err?.message || 'Could not save block button style.' });
    } finally {
      setSavingBlockCfg(false);
    }
  };

  const handleResetPerUserBlockStyle = async () => {
    if (!onSaveBlockButtonConfig) return;
    setSavingBlockCfg(true);
    setActionFeedback(null);
    try {
      await onSaveBlockButtonConfig(null, 'user', user.id);
      setCustomizingBlock(false);
      setActionFeedback({ type: 'ok', text: `Reset @${user.username}'s block button to your global style.` });
    } catch (err: any) {
      setActionFeedback({ type: 'err', text: err?.message || 'Could not reset block button style.' });
    } finally {
      setSavingBlockCfg(false);
    }
  };

  const handlePersistOverride = async (nextOverride: ViewerUserOverride, feedbackText: string) => {
    setOverrideDraft(nextOverride);
    if (!onSaveViewerOverride) return;
    setSavingOverride(true);
    setActionFeedback(null);
    try {
      await onSaveViewerOverride(user.id, nextOverride);
      setActionFeedback({ type: 'ok', text: feedbackText });
    } catch (err: any) {
      setActionFeedback({ type: 'err', text: err?.message || 'Could not save viewer setting.' });
    } finally {
      setSavingOverride(false);
    }
  };

  const friendReqStatus = viewerAccess?.friendRequestStatus || (isFriend ? 'friends' : 'none');

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <ProfileCardSurface
          user={displayedUser}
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
                  type="button"
                  disabled={actionBusy}
                  onClick={() => runAction(() => onStartDm(user.id))}
                  title={viewerAccess?.dmReason || 'Send Direct Message'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                    viewerAccess && !viewerAccess.canDm
                      ? 'border border-white/15 bg-white/10 text-slate-300 hover:bg-white/15'
                      : 'bg-blue-600 text-white hover:bg-blue-500'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message
                </button>
                {isFriend ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => runAction(() => onRemoveFriend(user.id), `Removed @${user.username} from friends.`)}
                    title="Remove friend"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs text-slate-300 hover:bg-white/10 transition-colors disabled:opacity-50"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                  </button>
                ) : friendReqStatus === 'incoming' && viewerAccess?.friendRequestId && onAcceptFriendRequest ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      runAction(
                        () => onAcceptFriendRequest(viewerAccess.friendRequestId!, user.id),
                        `Accepted friend request from @${user.username}.`
                      )
                    }
                    title="Accept incoming friend request"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 transition-colors disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept
                  </button>
                ) : friendReqStatus === 'outgoing' ? (
                  <span
                    title="Friend request already sent"
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-2 text-xs text-blue-200"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Pending
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => runAction(() => onAddFriend(user.id), `Friend request sent to @${user.username}.`)}
                    title={viewerAccess?.friendRequestReason || 'Send friend request'}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs text-slate-300 hover:bg-white/10 transition-colors disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                  </button>
                )}
                {(blockPlacement === 'header' || blockPlacement === 'both') && (
                  <BlockActionButton
                    config={activeBlockCfg}
                    isBlocked={isBlocked}
                    disabled={actionBusy}
                    onClick={() =>
                      runAction(
                        () => onToggleBlock(user.id, !isBlocked),
                        !isBlocked
                          ? `Blocked @${user.username}. Hidden on your side.`
                          : `Unblocked @${user.username}.`
                      )
                    }
                    compact
                  />
                )}
                {(placement === 'header' || placement === 'both') && (
                  <ReportActionButton config={activeReportCfg} onClick={() => onReport(user.id)} compact />
                )}
              </div>
            ) : (onEditLook || onEditProfile || onOpenPrivacySettings) ? (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {onEditLook && (
                  <button
                    type="button"
                    onClick={onEditLook}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Customize Look
                  </button>
                )}
                {onOpenPrivacySettings && (
                  <button
                    type="button"
                    onClick={onOpenPrivacySettings}
                    title="Profile visibility & privacy settings"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Visibility
                  </button>
                )}
                {onEditProfile && (
                  <button
                    type="button"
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(blockPlacement === 'footer' || blockPlacement === 'both') && (
                      <BlockActionButton
                        config={activeBlockCfg}
                        isBlocked={isBlocked}
                        disabled={actionBusy}
                        onClick={() =>
                          runAction(
                            () => onToggleBlock(user.id, !isBlocked),
                            !isBlocked
                              ? `Blocked @${user.username}. Hidden on your side.`
                              : `Unblocked @${user.username}.`
                          )
                        }
                      />
                    )}
                    {onSaveBlockButtonConfig && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomizingBlock((v) => !v);
                          setCustomizingReport(false);
                        }}
                        title="Customise Block Button (Only For You)"
                        className={`rounded-lg border p-1.5 transition-colors ${
                          customizingBlock
                            ? 'border-amber-500/50 bg-amber-600/20 text-amber-200'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowBlockPanel((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors ${
                        showBlockPanel || hasActiveVisualPreviewOverride(overrideDraft) || overrideDraft.muteUser
                          ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      Preview &amp; Block (You)
                    </button>

                    {canModerate && onOpenModUser && user.role !== 'owner' && (
                      <button
                        type="button"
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
                        onClick={() => {
                          setCustomizingReport((v) => !v);
                          setCustomizingBlock(false);
                        }}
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

                {showBlockPanel && (
                  <div className="rounded-xl border border-white/10 bg-black/45 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                          <span>Only-For-You Preview &amp; Block</span>
                        </div>
                        <p className="text-[10px] text-slate-400">Changes how @{user.username} looks only for you — never alters their real account</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewPanelTab('preview')}
                          className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                            viewPanelTab === 'preview'
                              ? 'bg-blue-600 text-white'
                              : 'border border-white/10 bg-[#090B10] text-slate-400 hover:text-white'
                          }`}
                        >
                          Preview Look
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewPanelTab('block')}
                          className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                            viewPanelTab === 'block'
                              ? 'bg-amber-600 text-white'
                              : 'border border-white/10 bg-[#090B10] text-slate-400 hover:text-white'
                          }`}
                        >
                          Block &amp; Safety
                        </button>
                      </div>
                    </div>

                    {viewPanelTab === 'preview' ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Nickname (Only You)</label>
                            <input
                              type="text"
                              maxLength={40}
                              value={overrideDraft.customDisplayName || ''}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customDisplayName: e.target.value })}
                              placeholder={user.profile.display_name}
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white placeholder-slate-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Status Preview</label>
                            <input
                              type="text"
                              maxLength={80}
                              value={overrideDraft.customStatus || ''}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customStatus: e.target.value })}
                              placeholder={user.profile.custom_status || 'Custom status...'}
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white placeholder-slate-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Card Theme</label>
                            <select
                              value={overrideDraft.customTheme || 'default'}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customTheme: e.target.value as any })}
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                            >
                              {PREVIEW_THEME_OPTIONS.map((t) => (
                                <option key={t.id} value={t.id}>{t.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Card Layout</label>
                            <select
                              value={overrideDraft.customCardLayout || 'default'}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customCardLayout: e.target.value as any })}
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                            >
                              <option value="default">Keep their layout</option>
                              <option value="standard">Standard</option>
                              <option value="compact">Compact</option>
                              <option value="centered">Centered</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Avatar Frame</label>
                            <select
                              value={overrideDraft.customDecoration || 'default'}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customDecoration: e.target.value as any })}
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                            >
                              <option value="default">Keep their frame</option>
                              {AVATAR_DECORATIONS.map((d) => (
                                <option key={d.id} value={d.id}>{d.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Card Effect</label>
                            <select
                              value={overrideDraft.customEffect || 'default'}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customEffect: e.target.value as any })}
                              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                            >
                              {PREVIEW_EFFECT_OPTIONS.map((ef) => (
                                <option key={ef.id} value={ef.id}>{ef.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2">
                          <span className="text-[11px] text-slate-300">Accent Colour Override</span>
                          <div className="flex items-center gap-1.5">
                            {PREVIEW_ACCENT_PRESETS.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setOverrideDraft({ ...overrideDraft, customAccentColor: hex })}
                                className={`h-4 w-4 rounded-full border ${
                                  (overrideDraft.customAccentColor || '').toLowerCase() === hex.toLowerCase()
                                    ? 'border-white scale-110'
                                    : 'border-white/20'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                            <input
                              type="color"
                              value={overrideDraft.customAccentColor || '#3B82F6'}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, customAccentColor: e.target.value })}
                              className="h-5 w-6 rounded border border-white/10 bg-transparent cursor-pointer"
                            />
                            {overrideDraft.customAccentColor && (
                              <button
                                type="button"
                                onClick={() => setOverrideDraft({ ...overrideDraft, customAccentColor: '' })}
                                className="text-[10px] text-slate-400 hover:text-white"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer">
                            <span>Hide custom theme</span>
                            <input
                              type="checkbox"
                              checked={Boolean(overrideDraft.hideCustomLook)}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, hideCustomLook: e.target.checked })}
                              className="accent-blue-500"
                            />
                          </label>
                          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer">
                            <span>Hide bio</span>
                            <input
                              type="checkbox"
                              checked={Boolean(overrideDraft.hideBio)}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, hideBio: e.target.checked })}
                              className="accent-blue-500"
                            />
                          </label>
                          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer">
                            <span>Hide badges</span>
                            <input
                              type="checkbox"
                              checked={Boolean(overrideDraft.hideBadges)}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, hideBadges: e.target.checked })}
                              className="accent-blue-500"
                            />
                          </label>
                          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer">
                            <span>Hide banner</span>
                            <input
                              type="checkbox"
                              checked={Boolean(overrideDraft.hideBanner)}
                              onChange={(e) => setOverrideDraft({ ...overrideDraft, hideBanner: e.target.checked })}
                              className="accent-blue-500"
                            />
                          </label>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingOverride}
                            onClick={() =>
                              handlePersistOverride(
                                {
                                  hideCustomLook: false,
                                  muteUser: Boolean(overrideDraft.muteUser),
                                  previewAsBlocked: false,
                                  customNote: overrideDraft.customNote || '',
                                  blockButton: overrideDraft.blockButton,
                                  customDisplayName: '',
                                  customStatus: '',
                                  customTheme: 'default',
                                  customAccentColor: '',
                                  customDecoration: 'default',
                                  customEffect: 'default',
                                  customCardLayout: 'default',
                                  hideBio: false,
                                  hideBadges: false,
                                  hideBanner: false,
                                },
                                `Reset visual preview for @${user.username} back to their real look.`
                              )
                            }
                            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10 disabled:opacity-50"
                          >
                            Reset Look
                          </button>
                          <button
                            type="button"
                            disabled={savingOverride}
                            onClick={() =>
                              handlePersistOverride(
                                overrideDraft,
                                `Preview style saved for @${user.username} (only you see this).`
                              )
                            }
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                          >
                            {savingOverride ? 'Saving...' : 'Save Preview (Only You)'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                              isBlocked
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                                : 'bg-white/10 text-slate-300 border border-white/10'
                            }`}
                          >
                            {isBlocked ? 'Blocked by you' : 'Not blocked'}
                          </span>
                          <BlockActionButton
                            config={activeBlockCfg}
                            isBlocked={isBlocked}
                            disabled={actionBusy}
                            compact
                            onClick={() =>
                              runAction(
                                () => onToggleBlock(user.id, !isBlocked),
                                !isBlocked
                                  ? `Blocked @${user.username}. Neither of you can message each other.`
                                  : `Unblocked @${user.username}.`
                              )
                            }
                          />
                        </div>

                        {viewerAccess && (
                          <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                            <div className="rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5">
                              <div className="text-slate-400">Messages</div>
                              <div className={viewerAccess.canDm ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                                {viewerAccess.canDm ? 'Allowed' : 'Restricted'}
                              </div>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5">
                              <div className="text-slate-400">Friends</div>
                              <div className={isFriend || viewerAccess.canFriendRequest ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                                {isFriend ? 'Friends' : viewerAccess.canFriendRequest ? 'Open' : 'Restricted'}
                              </div>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5">
                              <div className="text-slate-400">Profile</div>
                              <div className={!user.profile_restricted ? 'text-emerald-300 font-medium' : 'text-amber-300 font-medium'}>
                                {!user.profile_restricted ? 'Visible' : 'Limited'}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-[11px] text-slate-200 cursor-pointer">
                            <span className="inline-flex items-center gap-1.5">
                              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                              Mute user alerts &amp; effects (only for you)
                            </span>
                            <input
                              type="checkbox"
                              disabled={savingOverride}
                              checked={Boolean(overrideDraft.muteUser)}
                              onChange={(e) =>
                                handlePersistOverride(
                                  { ...overrideDraft, muteUser: e.target.checked },
                                  e.target.checked ? 'Muted on your side only.' : 'Unmuted on your side.'
                                )
                              }
                              className="accent-blue-500"
                            />
                          </label>

                          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-[11px] text-slate-200 cursor-pointer">
                            <span>Preview as blocked/restricted (only for you)</span>
                            <input
                              type="checkbox"
                              disabled={savingOverride}
                              checked={Boolean(overrideDraft.previewAsBlocked)}
                              onChange={(e) =>
                                handlePersistOverride(
                                  { ...overrideDraft, previewAsBlocked: e.target.checked },
                                  e.target.checked
                                    ? 'Blocked preview active for you only.'
                                    : 'Exited blocked preview.'
                                )
                              }
                              className="accent-amber-500"
                            />
                          </label>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={120}
                            value={overrideDraft.customNote || ''}
                            onChange={(e) => setOverrideDraft({ ...overrideDraft, customNote: e.target.value })}
                            placeholder="Private note about this user (only you see this)"
                            className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-white placeholder-slate-500"
                          />
                          <button
                            type="button"
                            disabled={savingOverride}
                            onClick={() => handlePersistOverride(overrideDraft, 'Private note saved for you.')}
                            className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {customizingBlock && onSaveBlockButtonConfig && (
                  <div className="rounded-xl border border-amber-500/25 bg-black/45 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-white block">Customise Block Button</span>
                        <span className="text-[10px] text-slate-400">Saved on your side only — never affects @{user.username}</span>
                      </div>
                      <BlockActionButton config={draftBlockCfg} isBlocked={isBlocked} compact />
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Apply Style To</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setBlockCfgScope('user')}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                            blockCfgScope === 'user'
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                              : 'border-white/10 bg-[#090B10] text-slate-400 hover:text-white'
                          }`}
                        >
                          Only @{user.username}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBlockCfgScope('global')}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                            blockCfgScope === 'global'
                              ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                              : 'border-white/10 bg-[#090B10] text-slate-400 hover:text-white'
                          }`}
                        >
                          All Profiles
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Style</label>
                        <select
                          value={draftBlockCfg.variant || 'outlined'}
                          onChange={(e) => setDraftBlockCfg({ ...draftBlockCfg, variant: e.target.value as any })}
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
                          value={draftBlockCfg.placement || 'footer'}
                          onChange={(e) => setDraftBlockCfg({ ...draftBlockCfg, placement: e.target.value as any })}
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                        >
                          <option value="footer">Bottom Bar (Always Visible)</option>
                          <option value="header">Top Actions Row</option>
                          <option value="both">Both Top &amp; Bottom</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Block Label</label>
                        <input
                          type="text"
                          maxLength={24}
                          value={draftBlockCfg.label ?? 'Block'}
                          onChange={(e) => setDraftBlockCfg({ ...draftBlockCfg, label: e.target.value })}
                          placeholder="Block"
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Unblock Label</label>
                        <input
                          type="text"
                          maxLength={24}
                          value={draftBlockCfg.unblockLabel ?? 'Unblock'}
                          onChange={(e) => setDraftBlockCfg({ ...draftBlockCfg, unblockLabel: e.target.value })}
                          placeholder="Unblock"
                          className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2 py-1.5 text-[11px] text-white"
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer">
                      <span>Show Ban Icon</span>
                      <input
                        type="checkbox"
                        checked={draftBlockCfg.showIcon !== false}
                        onChange={(e) => setDraftBlockCfg({ ...draftBlockCfg, showIcon: e.target.checked })}
                        className="accent-amber-500"
                      />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        {BLOCK_COLOR_PRESETS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setDraftBlockCfg({ ...draftBlockCfg, color: c.hex })}
                            title={c.label}
                            className={`h-5 w-5 rounded-full border transition-transform ${
                              (draftBlockCfg.color || '#F59E0B').toLowerCase() === c.hex.toLowerCase()
                                ? 'border-white scale-110'
                                : 'border-white/20 opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={draftBlockCfg.color || '#F59E0B'}
                          onChange={(e) => setDraftBlockCfg({ ...draftBlockCfg, color: e.target.value })}
                          title="Custom colour"
                          className="h-5 w-6 rounded border border-white/10 bg-transparent cursor-pointer"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {viewerOverride?.blockButton && (
                          <button
                            type="button"
                            disabled={savingBlockCfg}
                            onClick={handleResetPerUserBlockStyle}
                            className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 disabled:opacity-50"
                          >
                            Reset Override
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setCustomizingBlock(false)}
                          className="rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingBlockCfg}
                          onClick={handleSaveBlockStyle}
                          className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-500 disabled:opacity-50"
                        >
                          {savingBlockCfg ? 'Saving...' : 'Save Style'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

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
          {actionFeedback && (
            <div
              className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                actionFeedback.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {actionFeedback.text}
            </div>
          )}

          {displayedUser.profile_restricted && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{displayedUser.restriction_reason || 'This profile is limited by the user’s privacy settings.'}</span>
            </div>
          )}

          {!isSelf && overrideDraft.customNote && (
            <div className="mb-3 rounded-lg border border-blue-500/25 bg-blue-500/10 px-3 py-2 text-[11px] text-blue-200">
              <span className="font-semibold">Note (Only for you):</span> {overrideDraft.customNote}
            </div>
          )}

          {displayedUser.profile?.bio && (
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs font-medium opacity-70 mb-1">About</p>
              <p className="text-sm leading-relaxed whitespace-pre-wrap opacity-90">{displayedUser.profile.bio}</p>
            </div>
          )}

          {!displayedUser.profile_restricted && displayedUser.profile?.show_timezone !== 0 && displayedUser.timezone && (
            <div className="mt-2.5 text-[11px] opacity-70">
              Timezone: <span className="font-mono">{displayedUser.timezone}</span>
            </div>
          )}

          {badges.length > 0 && (
            <div className="border-t border-white/10 pt-3 mt-3">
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

          {displayedMutuals.length > 0 && !isSelf && (
            <div className="border-t border-white/10 pt-3 mt-3">
              <p className="text-xs font-medium opacity-70 mb-1.5">Mutual Communities</p>
              <div className="flex flex-wrap gap-1.5 text-xs opacity-90">
                {displayedMutuals.map((c) => (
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
