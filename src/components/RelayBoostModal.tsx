import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  History,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { AVATAR_DECORATIONS, ProfileCardSurface, ReportActionButton } from './AvatarAndBadge';
import { ImageCropModal } from './ImageCropModal';
import type { AuthUser, CustomAsset, ProfileThemeConfig, SavedTheme } from '../types';

export type BoostStudioMode = 'presets' | 'advanced' | 'uploads' | 'mix';

const PRESET_BANNERS = [
  { label: 'Nocturnal Horizon', url: '/src/assets/images/relay_banner_cosmos_1795682020310.jpg' },
  { label: 'Obsidian Ridge', url: '/src/assets/images/relay_banner_horizon_1795682020091.jpg' },
  { label: 'Acoustic Studio', url: '/src/assets/images/relay_hero_banner_1795682018504.jpg' },
];

const THEME_PRESETS: {
  id: string;
  label: string;
  profile_theme: AuthUser['profile']['profile_theme'];
  accent: string;
  config: ProfileThemeConfig;
  decoration?: AuthUser['profile']['profile_decoration'];
  effect?: AuthUser['profile']['profile_effect'];
}[] = [
  {
    id: 'obsidian',
    label: 'Obsidian Dark',
    profile_theme: 'obsidian',
    accent: '#3B82F6',
    config: { primaryColor: '#10131C', secondaryColor: '#090B10', accentColor: '#3B82F6', gradientEnabled: false },
  },
  {
    id: 'purple-blue',
    label: 'Purple & Blue',
    profile_theme: 'custom',
    accent: '#6366F1',
    config: {
      primaryColor: '#4F46E5',
      secondaryColor: '#2563EB',
      accentColor: '#818CF8',
      backgroundColor: '#0D1024',
      borderColor: '#6366F1',
      textColor: '#F8FAFC',
      gradientEnabled: true,
      gradientColors: ['#4F46E5', '#2563EB', '#0EA5E9'],
      gradientAngle: 135,
      opacity: 96,
      intensity: 80,
      glowEffect: 'soft',
      borderEffect: 'solid',
    },
    effect: 'aurora-drift',
  },
  {
    id: 'black-red',
    label: 'Black & Red',
    profile_theme: 'crimson',
    accent: '#EF4444',
    config: {
      primaryColor: '#991B1B',
      secondaryColor: '#09090B',
      accentColor: '#EF4444',
      backgroundColor: '#09090B',
      borderColor: '#DC2626',
      textColor: '#FEF2F2',
      gradientEnabled: true,
      gradientColors: ['#991B1B', '#18181B'],
      gradientAngle: 155,
      opacity: 98,
      intensity: 85,
      bannerOverlay: 'crimson',
      glowEffect: 'soft',
    },
    decoration: 'crimson-edge',
    effect: 'ember-glow',
  },
  {
    id: 'pink-white',
    label: 'Sakura Pink & White',
    profile_theme: 'sakura',
    accent: '#EC4899',
    config: {
      primaryColor: '#F472B6',
      secondaryColor: '#F8FAFC',
      accentColor: '#EC4899',
      backgroundColor: '#241320',
      borderColor: '#F9A8D4',
      textColor: '#FDF2F8',
      gradientEnabled: true,
      gradientColors: ['#BE185D', '#3B1932'],
      gradientAngle: 135,
      opacity: 95,
      intensity: 75,
    },
    decoration: 'sakura-petal',
    effect: 'sakura-drift',
  },
  {
    id: 'cyan-graphite',
    label: 'Cyan & Graphite',
    profile_theme: 'custom',
    accent: '#06B6D4',
    config: {
      primaryColor: '#06B6D4',
      secondaryColor: '#1E293B',
      accentColor: '#22D3EE',
      backgroundColor: '#0F172A',
      borderColor: '#0891B2',
      textColor: '#ECFEFF',
      gradientEnabled: true,
      gradientColors: ['#0E7490', '#0F172A'],
      gradientAngle: 120,
      opacity: 96,
      intensity: 82,
      patternEffect: 'grid',
    },
    decoration: 'holo-grid',
    effect: 'grid-shimmer',
  },
  {
    id: 'cyberpunk',
    label: 'Cyberpunk Neon',
    profile_theme: 'cyberpunk',
    accent: '#D946EF',
    config: {
      primaryColor: '#D946EF',
      secondaryColor: '#06B6D4',
      accentColor: '#F43F5E',
      backgroundColor: '#120826',
      borderColor: '#D946EF',
      textColor: '#FAF5FF',
      gradientEnabled: true,
      gradientColors: ['#9333EA', '#0F172A', '#06B6D4'],
      gradientAngle: 135,
      opacity: 94,
      intensity: 90,
      glowEffect: 'neon',
      borderEffect: 'glow',
      patternEffect: 'diagonal',
    },
    decoration: 'cyber-neon',
    effect: 'neon-scan',
  },
  {
    id: 'aurora',
    label: 'Nordic Aurora',
    profile_theme: 'aurora',
    accent: '#38BDF8',
    config: {
      primaryColor: '#0EA5E9',
      secondaryColor: '#10B981',
      accentColor: '#38BDF8',
      gradientEnabled: true,
      gradientColors: ['#0284C7', '#065F46'],
      gradientAngle: 145,
      opacity: 95,
      intensity: 78,
      bannerOverlay: 'aurora',
    },
    decoration: 'orbit',
    effect: 'aurora-drift',
  },
  {
    id: 'emerald',
    label: 'Nocturnal Emerald',
    profile_theme: 'emerald',
    accent: '#10B981',
    config: { primaryColor: '#065F46', secondaryColor: '#0B1115', accentColor: '#10B981', gradientEnabled: false },
    decoration: 'prism',
  },
];

function hexToRgbString(hex: string): string {
  const c = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(c)) return '59, 130, 246';
  return `${parseInt(c.slice(0, 2), 16)}, ${parseInt(c.slice(2, 4), 16)}, ${parseInt(c.slice(4, 6), 16)}`;
}

function rgbStringToHex(val: string): string | null {
  const parts = val.split(/[,\s]+/).map((n) => Number(n.trim()));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return '#' + parts.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function ColorInputField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [rgbDraft, setRgbDraft] = useState(hexToRgbString(value));
  useEffect(() => {
    setRgbDraft(hexToRgbString(value));
  }, [value]);

  return (
    <div className="rounded-lg border border-white/10 bg-[#090B10] p-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>{label}</span>
        <span className="font-mono text-slate-300">{value.toUpperCase()}</span>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-9 rounded border border-white/10 bg-transparent cursor-pointer shrink-0"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => {
            if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value);
          }}
          placeholder="#3B82F6"
          className="w-20 rounded border border-white/10 bg-[#10131C] px-2 py-1 font-mono text-[11px] text-white"
        />
        <input
          type="text"
          value={rgbDraft}
          onChange={(e) => {
            setRgbDraft(e.target.value);
            const hex = rgbStringToHex(e.target.value);
            if (hex) onChange(hex);
          }}
          placeholder="R, G, B"
          title="RGB values (e.g. 59, 130, 246)"
          className="flex-1 min-w-0 rounded border border-white/10 bg-[#10131C] px-2 py-1 font-mono text-[11px] text-slate-300"
        />
      </div>
    </div>
  );
}

export function RelayBoostModal({
  currentUser,
  assets,
  initialMode = 'presets',
  onClose,
  onUserUpdated,
  onAssetsUpdated,
}: {
  currentUser: AuthUser;
  assets: CustomAsset[];
  initialMode?: BoostStudioMode;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onAssetsUpdated: () => Promise<void>;
}) {
  const [studioMode, setStudioMode] = useState<BoostStudioMode>(initialMode);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.profile.avatar_url || '');
  const [bannerUrl, setBannerUrl] = useState(currentUser.profile.banner_url || '');
  const [accentColor, setAccentColor] = useState(currentUser.profile.accent_color || '#3B82F6');
  const [theme, setTheme] = useState(currentUser.profile.profile_theme || 'obsidian');
  const [decoration, setDecoration] = useState(currentUser.profile.profile_decoration || 'none');
  const [effect, setEffect] = useState(currentUser.profile.profile_effect || 'none');
  const [animationsEnabled, setAnimationsEnabled] = useState(currentUser.profile.animations_enabled !== 0);
  const [chatBg, setChatBg] = useState(currentUser.profile.chat_background || 'default');
  const [msgStyle, setMsgStyle] = useState(currentUser.profile.message_style || 'cozy');
  const [customStatus, setCustomStatus] = useState(currentUser.profile.custom_status || '');
  const [statusExpiryMins, setStatusExpiryMins] = useState<string>('');

  const [themeConfig, setThemeConfig] = useState<ProfileThemeConfig>(() => ({
    primaryColor: '#3B82F6',
    secondaryColor: '#0F172A',
    accentColor: currentUser.profile.accent_color || '#3B82F6',
    backgroundColor: '#10131C',
    textColor: '#F8FAFC',
    borderColor: '#334155',
    gradientEnabled: false,
    gradientColors: ['#3B82F6', '#8B5CF6'],
    gradientAngle: 135,
    opacity: 98,
    intensity: 80,
    bannerOverlay: 'none',
    glowEffect: 'none',
    borderEffect: 'none',
    patternEffect: 'none',
    cardLayout: 'standard',
    statusStyle: 'subtle',
    ...(currentUser.profile.theme_config || {}),
  }));

  const [savedThemes, setSavedThemes] = useState<SavedTheme[]>([]);
  const [themeNameInput, setThemeNameInput] = useState('');
  const [cropJob, setCropJob] = useState<{ file: File; mode: 'avatar' | 'banner' } | null>(null);

  const [newAssetType, setNewAssetType] = useState<'emoji' | 'sticker' | 'sound'>('emoji');
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetValue, setNewAssetValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const draftStorageKey = `relay_boost_draft_${currentUser.id}`;
  const defaultThemeConfig = useMemo<ProfileThemeConfig>(
    () => ({
      primaryColor: '#3B82F6',
      secondaryColor: '#0F172A',
      accentColor: currentUser.profile.accent_color || '#3B82F6',
      backgroundColor: '#10131C',
      textColor: '#F8FAFC',
      borderColor: '#334155',
      gradientEnabled: false,
      gradientColors: ['#3B82F6', '#8B5CF6'],
      gradientAngle: 135,
      opacity: 98,
      intensity: 80,
      bannerOverlay: 'none',
      glowEffect: 'none',
      borderEffect: 'none',
      patternEffect: 'none',
      cardLayout: 'standard',
      statusStyle: 'subtle',
      ...(currentUser.profile.theme_config || {}),
    }),
    [currentUser.profile]
  );

  const [pendingDraft, setPendingDraft] = useState<{
    avatarUrl?: string;
    bannerUrl?: string;
    accentColor?: string;
    theme?: AuthUser['profile']['profile_theme'];
    decoration?: AuthUser['profile']['profile_decoration'];
    effect?: AuthUser['profile']['profile_effect'];
    animationsEnabled?: boolean;
    chatBg?: string;
    msgStyle?: AuthUser['profile']['message_style'];
    customStatus?: string;
    themeConfig?: ProfileThemeConfig;
  } | null>(null);

  const skipFirstDraftWriteRef = useRef(true);

  const hasUnsavedChanges = useMemo(() => {
    return (
      avatarUrl !== (currentUser.profile.avatar_url || '') ||
      bannerUrl !== (currentUser.profile.banner_url || '') ||
      accentColor !== (currentUser.profile.accent_color || '#3B82F6') ||
      theme !== (currentUser.profile.profile_theme || 'obsidian') ||
      decoration !== (currentUser.profile.profile_decoration || 'none') ||
      effect !== (currentUser.profile.profile_effect || 'none') ||
      animationsEnabled !== (currentUser.profile.animations_enabled !== 0) ||
      chatBg !== (currentUser.profile.chat_background || 'default') ||
      msgStyle !== (currentUser.profile.message_style || 'cozy') ||
      customStatus !== (currentUser.profile.custom_status || '') ||
      JSON.stringify(themeConfig) !== JSON.stringify(defaultThemeConfig)
    );
  }, [
    avatarUrl,
    bannerUrl,
    accentColor,
    theme,
    decoration,
    effect,
    animationsEnabled,
    chatBg,
    msgStyle,
    customStatus,
    themeConfig,
    currentUser.profile,
    defaultThemeConfig,
  ]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const differsFromServer =
            (parsed.avatarUrl ?? '') !== (currentUser.profile.avatar_url || '') ||
            (parsed.bannerUrl ?? '') !== (currentUser.profile.banner_url || '') ||
            (parsed.accentColor ?? '#3B82F6') !== (currentUser.profile.accent_color || '#3B82F6') ||
            (parsed.theme ?? 'obsidian') !== (currentUser.profile.profile_theme || 'obsidian') ||
            (parsed.decoration ?? 'none') !== (currentUser.profile.profile_decoration || 'none') ||
            (parsed.effect ?? 'none') !== (currentUser.profile.profile_effect || 'none') ||
            (parsed.chatBg ?? 'default') !== (currentUser.profile.chat_background || 'default') ||
            (parsed.msgStyle ?? 'cozy') !== (currentUser.profile.message_style || 'cozy') ||
            (parsed.customStatus ?? '') !== (currentUser.profile.custom_status || '') ||
            JSON.stringify(parsed.themeConfig || {}) !== JSON.stringify(defaultThemeConfig);
          if (differsFromServer) {
            setPendingDraft(parsed);
          } else {
            localStorage.removeItem(draftStorageKey);
          }
        }
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  useEffect(() => {
    if (skipFirstDraftWriteRef.current) {
      skipFirstDraftWriteRef.current = false;
      return;
    }
    try {
      if (hasUnsavedChanges) {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            avatarUrl,
            bannerUrl,
            accentColor,
            theme,
            decoration,
            effect,
            animationsEnabled,
            chatBg,
            msgStyle,
            customStatus,
            themeConfig,
          })
        );
      } else {
        localStorage.removeItem(draftStorageKey);
      }
    } catch {}
  }, [
    draftStorageKey,
    hasUnsavedChanges,
    avatarUrl,
    bannerUrl,
    accentColor,
    theme,
    decoration,
    effect,
    animationsEnabled,
    chatBg,
    msgStyle,
    customStatus,
    themeConfig,
  ]);

  const clearDraft = () => {
    setPendingDraft(null);
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {}
  };

  const restoreDraft = () => {
    if (!pendingDraft) return;
    if (pendingDraft.avatarUrl !== undefined) setAvatarUrl(pendingDraft.avatarUrl);
    if (pendingDraft.bannerUrl !== undefined) setBannerUrl(pendingDraft.bannerUrl);
    if (pendingDraft.accentColor !== undefined) setAccentColor(pendingDraft.accentColor);
    if (pendingDraft.theme !== undefined) setTheme(pendingDraft.theme);
    if (pendingDraft.decoration !== undefined) setDecoration(pendingDraft.decoration);
    if (pendingDraft.effect !== undefined) setEffect(pendingDraft.effect);
    if (pendingDraft.animationsEnabled !== undefined) setAnimationsEnabled(pendingDraft.animationsEnabled);
    if (pendingDraft.chatBg !== undefined) setChatBg(pendingDraft.chatBg);
    if (pendingDraft.msgStyle !== undefined) setMsgStyle(pendingDraft.msgStyle);
    if (pendingDraft.customStatus !== undefined) setCustomStatus(pendingDraft.customStatus);
    if (pendingDraft.themeConfig) setThemeConfig((prev) => ({ ...prev, ...pendingDraft.themeConfig }));
    setPendingDraft(null);
    setNotice('Restored your unsaved profile look draft into live preview.');
  };

  useEffect(() => {
    api<{ themes: SavedTheme[] }>('/auth/themes')
      .then((r) => setSavedThemes(r.themes || []))
      .catch(() => {});
  }, []);

  const previewUser: AuthUser = {
    ...currentUser,
    profile: {
      ...currentUser.profile,
      avatar_url: avatarUrl,
      banner_url: bannerUrl,
      accent_color: accentColor,
      profile_theme: theme as any,
      profile_decoration: decoration as any,
      profile_effect: effect as any,
      animations_enabled: animationsEnabled ? 1 : 0,
      chat_background: chatBg,
      message_style: msgStyle,
      custom_status: customStatus,
      theme_config: themeConfig,
    },
  };

  const syncStatesFromUser = (u: AuthUser) => {
    setAvatarUrl(u.profile.avatar_url || '');
    setBannerUrl(u.profile.banner_url || '');
    setAccentColor(u.profile.accent_color || '#3B82F6');
    setTheme(u.profile.profile_theme || 'obsidian');
    setDecoration(u.profile.profile_decoration || 'none');
    setEffect(u.profile.profile_effect || 'none');
    setAnimationsEnabled(u.profile.animations_enabled !== 0);
    setChatBg(u.profile.chat_background || 'default');
    setMsgStyle(u.profile.message_style || 'cozy');
    setCustomStatus(u.profile.custom_status || '');
    setThemeConfig({
      primaryColor: '#3B82F6',
      secondaryColor: '#0F172A',
      accentColor: u.profile.accent_color || '#3B82F6',
      backgroundColor: '#10131C',
      textColor: '#F8FAFC',
      borderColor: '#334155',
      gradientEnabled: false,
      gradientColors: ['#3B82F6', '#8B5CF6'],
      gradientAngle: 135,
      opacity: 98,
      intensity: 80,
      bannerOverlay: 'none',
      glowEffect: 'none',
      borderEffect: 'none',
      patternEffect: 'none',
      cardLayout: 'standard',
      statusStyle: 'subtle',
      ...(u.profile.theme_config || {}),
    });
  };

  const saveBoost = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await api<{ user: AuthUser; themes?: SavedTheme[] }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          avatar_url: avatarUrl,
          banner_url: bannerUrl,
          accent_color: accentColor,
          profile_theme: theme,
          profile_decoration: decoration,
          profile_effect: effect,
          theme_config: themeConfig,
          animations_enabled: animationsEnabled,
          chat_background: chatBg,
          message_style: msgStyle,
          custom_status: customStatus,
          status_expires_in_minutes: statusExpiryMins === '' ? undefined : Number(statusExpiryMins),
        }),
      });
      onUserUpdated(res.user);
      if (res.themes) setSavedThemes(res.themes);
      clearDraft();
      setNotice('Profile look saved permanently and synced across Relay.');
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  const resetAppearance = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await api<{ user: AuthUser; themes?: SavedTheme[] }>('/auth/profile/reset', { method: 'POST' });
      onUserUpdated(res.user);
      syncStatesFromUser(res.user);
      if (res.themes) setSavedThemes(res.themes);
      clearDraft();
      setNotice('Reset to Obsidian defaults. Your previous look was automatically backed up in Saved Profile Looks.');
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveThemePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!themeNameInput.trim()) return;
    try {
      const res = await api<{ theme: SavedTheme }>('/auth/themes', {
        method: 'POST',
        body: JSON.stringify({
          name: themeNameInput.trim(),
          profile_theme: theme,
          accent_color: accentColor,
          profile_decoration: decoration,
          profile_effect: effect,
          theme_config: themeConfig,
          avatar_url: avatarUrl,
          banner_url: bannerUrl,
          chat_background: chatBg,
          message_style: msgStyle,
          animations_enabled: animationsEnabled,
          display_name: currentUser.profile.display_name,
          bio: currentUser.profile.bio,
          custom_status: customStatus,
        }),
      });
      setSavedThemes((prev) => [res.theme, ...prev.filter((t) => t.id !== res.theme.id)]);
      setThemeNameInput('');
      setNotice(`Saved full profile look "${res.theme.name}".`);
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const previewSavedTheme = (st: SavedTheme) => {
    setTheme(st.profile_theme as any);
    setAccentColor(st.accent_color);
    setDecoration(st.profile_decoration as any);
    setEffect(st.profile_effect as any);
    if (st.avatar_url !== undefined) setAvatarUrl(st.avatar_url);
    if (st.banner_url !== undefined) setBannerUrl(st.banner_url);
    if (st.chat_background) setChatBg(st.chat_background);
    if (st.message_style) setMsgStyle(st.message_style);
    if (st.animations_enabled !== undefined) setAnimationsEnabled(st.animations_enabled !== 0);
    if (st.custom_status !== undefined) setCustomStatus(st.custom_status);
    setThemeConfig((prev) => ({ ...prev, ...(st.theme_config || {}) }));
    setNotice(`Loaded "${st.name}" into live preview. Click "Save Relay Boost Settings" to apply.`);
  };

  const applyAndSaveLook = async (st: SavedTheme) => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await api<{ user: AuthUser; themes: SavedTheme[] }>(`/auth/themes/${st.id}/apply`, {
        method: 'POST',
        body: JSON.stringify({ includeIdentity: false }),
      });
      onUserUpdated(res.user);
      syncStatesFromUser(res.user);
      if (res.themes) setSavedThemes(res.themes);
      clearDraft();
      setNotice(`Applied and saved "${st.name}" permanently.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteSavedTheme = async (id: number) => {
    try {
      await api(`/auth/themes/${id}`, { method: 'DELETE' });
      setSavedThemes((prev) => prev.filter((t) => t.id !== id));
    } catch {}
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim() || !newAssetValue.trim()) return;
    try {
      await api('/assets', {
        method: 'POST',
        body: JSON.stringify({
          type: newAssetType,
          name: newAssetName.trim(),
          asset_url: newAssetValue.trim(),
          is_animated: true,
        }),
      });
      setNewAssetName('');
      setNewAssetValue('');
      await onAssetsUpdated();
    } catch (err: any) {
      setNotice(err.message);
    }
  };

  const handleDeleteAsset = async (id: number) => {
    try {
      await api(`/assets/${id}`, { method: 'DELETE' });
      await onAssetsUpdated();
    } catch {}
  };

  const myAssets = assets.filter((a) => a.owner_id === currentUser.id);
  const gradStops = themeConfig.gradientColors && themeConfig.gradientColors.length >= 2
    ? themeConfig.gradientColors
    : [themeConfig.primaryColor || '#3B82F6', themeConfig.secondaryColor || '#8B5CF6'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0F121A] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + 4 Editing Modes */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="font-display text-base font-bold text-white">Relay Boost Studio</h2>
              <p className="text-xs text-slate-400">Free multi-colour themes, crop/zoom uploads, decorations, and visuals for everyone.</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#090B10] p-1 text-xs">
              {(
                [
                  { id: 'presets', label: 'Preset Mode', icon: Sparkles },
                  { id: 'advanced', label: 'Advanced Colours', icon: Palette },
                  { id: 'uploads', label: 'Upload & Crop', icon: Upload },
                  { id: 'mix', label: 'Mix & Match', icon: Sliders },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setStudioMode(m.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                      studioMode === m.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{m.label}</span>
                  </button>
                );
              })}
            </div>
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
          {/* Controls Column */}
          <div className="lg:col-span-7 space-y-5">
            {pendingDraft && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <span className="flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 shrink-0" />
                  You have an unsaved profile look draft from an earlier edit.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={restoreDraft}
                    className="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    Restore Draft
                  </button>
                  <button
                    type="button"
                    onClick={clearDraft}
                    className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}

            {notice && (
              <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3.5 py-2 text-xs text-blue-200">
                {notice}
              </div>
            )}

            {/* MODE 1: PRESET MODE */}
            {studioMode === 'presets' && (
              <div className="space-y-5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white mb-2">Ready-Made Multi-Colour Themes</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {THEME_PRESETS.map((p) => {
                      const active = theme === p.profile_theme && accentColor.toLowerCase() === p.accent.toLowerCase();
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setTheme(p.profile_theme);
                            setAccentColor(p.accent);
                            setThemeConfig((prev) => ({ ...prev, ...p.config }));
                            if (p.decoration) setDecoration(p.decoration);
                            if (p.effect) setEffect(p.effect);
                          }}
                          className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-colors ${
                            active ? 'border-blue-500 bg-blue-600/15' : 'border-white/10 bg-[#090B10] hover:border-white/25'
                          }`}
                        >
                          <div
                            className="h-6 w-full rounded-md border border-white/10"
                            style={{
                              background: p.config.gradientEnabled && p.config.gradientColors
                                ? `linear-gradient(135deg, ${p.config.gradientColors.join(', ')})`
                                : p.accent,
                            }}
                          />
                          <span className="text-xs font-medium text-white">{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {savedThemes.length > 0 && (
                  <div className="border-t border-white/10 pt-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-300">Saved Profile Looks & Backups</h4>
                      <span className="text-[11px] text-slate-500">Remembers avatar, banner, colours & layout</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {savedThemes.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090B10] p-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-5 h-5 rounded-md border border-white/15 shrink-0"
                              style={{ backgroundColor: st.accent_color }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-white truncate">{st.name}</span>
                                {st.is_autosave === 1 && (
                                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 shrink-0">
                                    Auto-Saved
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500 capitalize truncate">
                                {st.profile_theme} · {st.profile_decoration !== 'none' ? st.profile_decoration : 'classic'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => previewSavedTheme(st)}
                              className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                              title="Load into live preview"
                            >
                              Preview
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => applyAndSaveLook(st)}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-600/25 border border-blue-500/40 px-2 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-600/40"
                              title="Apply and save immediately"
                            >
                              <Check className="w-3 h-3" /> Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSavedTheme(st.id)}
                              className="rounded p-1 text-slate-500 hover:text-red-400"
                              title="Delete saved look"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* MODE 2: ADVANCED COLOUR & GRADIENT EDITOR */}
            {studioMode === 'advanced' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-white">Multi-Colour HEX / RGB Customiser</h3>
                  <button
                    type="button"
                    onClick={() => setTheme('custom')}
                    className="text-xs text-blue-400 hover:underline"
                  >
                    Active: {theme === 'custom' ? 'Custom Mix' : theme}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <ColorInputField
                    label="Primary Colour"
                    value={themeConfig.primaryColor || '#3B82F6'}
                    onChange={(v) => { setTheme('custom'); setThemeConfig({ ...themeConfig, primaryColor: v }); }}
                  />
                  <ColorInputField
                    label="Secondary Colour"
                    value={themeConfig.secondaryColor || '#0F172A'}
                    onChange={(v) => { setTheme('custom'); setThemeConfig({ ...themeConfig, secondaryColor: v }); }}
                  />
                  <ColorInputField
                    label="Accent Colour"
                    value={accentColor}
                    onChange={(v) => { setAccentColor(v); setThemeConfig({ ...themeConfig, accentColor: v }); }}
                  />
                  <ColorInputField
                    label="Card Background"
                    value={themeConfig.backgroundColor || '#10131C'}
                    onChange={(v) => { setTheme('custom'); setThemeConfig({ ...themeConfig, backgroundColor: v }); }}
                  />
                  <ColorInputField
                    label="Text Colour"
                    value={themeConfig.textColor || '#F8FAFC'}
                    onChange={(v) => { setTheme('custom'); setThemeConfig({ ...themeConfig, textColor: v }); }}
                  />
                  <ColorInputField
                    label="Border Colour"
                    value={themeConfig.borderColor || '#334155'}
                    onChange={(v) => { setTheme('custom'); setThemeConfig({ ...themeConfig, borderColor: v }); }}
                  />
                </div>

                {/* Multi-stop gradient & sliders */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span className="font-medium text-white">Multi-Stop Gradient Background</span>
                    <input
                      type="checkbox"
                      checked={Boolean(themeConfig.gradientEnabled)}
                      onChange={(e) => {
                        setTheme('custom');
                        setThemeConfig({ ...themeConfig, gradientEnabled: e.target.checked });
                      }}
                      className="accent-blue-500"
                    />
                  </label>

                  {themeConfig.gradientEnabled && (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {gradStops.map((stop, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Stop {idx + 1}</span>
                            <input
                              type="color"
                              value={stop}
                              onChange={(e) => {
                                const next = [...gradStops];
                                next[idx] = e.target.value;
                                setThemeConfig({ ...themeConfig, gradientColors: next });
                              }}
                              className="h-7 w-9 rounded border border-white/10 bg-transparent cursor-pointer"
                            />
                          </div>
                        ))}
                        {gradStops.length < 3 && (
                          <button
                            type="button"
                            onClick={() => setThemeConfig({ ...themeConfig, gradientColors: [...gradStops, '#EC4899'] })}
                            className="rounded border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/5"
                          >
                            + 3rd Stop
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Direction</span>
                            <span>{themeConfig.gradientAngle ?? 135}°</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            value={themeConfig.gradientAngle ?? 135}
                            onChange={(e) => setThemeConfig({ ...themeConfig, gradientAngle: Number(e.target.value) })}
                            className="w-full accent-blue-500"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Transparency</span>
                            <span>{themeConfig.opacity ?? 98}%</span>
                          </div>
                          <input
                            type="range"
                            min={35}
                            max={100}
                            value={themeConfig.opacity ?? 98}
                            onChange={(e) => setThemeConfig({ ...themeConfig, opacity: Number(e.target.value) })}
                            className="w-full accent-blue-500"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Intensity</span>
                            <span>{themeConfig.intensity ?? 80}%</span>
                          </div>
                          <input
                            type="range"
                            min={15}
                            max={100}
                            value={themeConfig.intensity ?? 80}
                            onChange={(e) => setThemeConfig({ ...themeConfig, intensity: Number(e.target.value) })}
                            className="w-full accent-blue-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Save Named Look */}
                <form onSubmit={handleSaveThemePreset} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={themeNameInput}
                    onChange={(e) => setThemeNameInput(e.target.value)}
                    placeholder="Save this full profile look (banner, colours, frame)..."
                    className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-2 text-xs font-medium text-blue-200 hover:bg-blue-600/30"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" /> Save Look
                  </button>
                </form>
              </div>
            )}

            {/* MODE 3: UPLOAD & CROP MODE */}
            {studioMode === 'uploads' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-semibold text-white">Profile Picture (Crop, Zoom, GIF Supported)</h4>
                      <p className="text-[11px] text-slate-400">PNG, JPG, WEBP, GIF, or AVIF uploaded from your device.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" /> {avatarUrl ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) setCropJob({ file: f, mode: 'avatar' });
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setAvatarUrl('')}
                          className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:text-red-300"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-semibold text-white">Profile Banner (Crop, Reposition & Overlays)</h4>
                      <p className="text-[11px] text-slate-400">Supports artwork, photos, gradients, and animated GIFs.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" /> {bannerUrl ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) setCropJob({ file: f, mode: 'banner' });
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      {bannerUrl && (
                        <button
                          type="button"
                          onClick={() => setBannerUrl('')}
                          className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:text-red-300"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {PRESET_BANNERS.map((b) => (
                      <button
                        key={b.url}
                        type="button"
                        onClick={() => setBannerUrl(b.url)}
                        className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                          bannerUrl === b.url
                            ? 'border-blue-500 bg-blue-600/20 text-white'
                            : 'border-white/10 bg-[#10131C] text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>

                  <div className="pt-1">
                    <label className="block text-[11px] text-slate-400 mb-1">Banner Tint / Overlay Gradient</label>
                    <select
                      value={themeConfig.bannerOverlay || 'none'}
                      onChange={(e) => setThemeConfig({ ...themeConfig, bannerOverlay: e.target.value as any })}
                      className="w-full rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white"
                    >
                      <option value="none">Default Subtle Vignette</option>
                      <option value="dark">Deep Cinema Vignette</option>
                      <option value="cobalt">Cobalt Tint Gradient</option>
                      <option value="crimson">Crimson Dusk Gradient</option>
                      <option value="aurora">Aurora Glow Overlay</option>
                    </select>
                  </div>
                </div>

                {/* Custom Emojis, Stickers & Soundboard */}
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-white">Custom Emojis, Stickers & Soundboard</h4>
                  <form onSubmit={handleCreateAsset} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={newAssetType}
                      onChange={(e) => setNewAssetType(e.target.value as any)}
                      className="rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="emoji">Custom Emoji</option>
                      <option value="sticker">Custom Sticker</option>
                      <option value="sound">Soundboard</option>
                    </select>
                    <input
                      type="text"
                      value={newAssetName}
                      onChange={(e) => setNewAssetName(e.target.value)}
                      placeholder="Name (e.g. Star)"
                      className="rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newAssetValue}
                      onChange={(e) => setNewAssetValue(e.target.value)}
                      placeholder={newAssetType === 'emoji' ? '🌟' : newAssetType === 'sticker' ? 'Sticker text' : 'synth:bell'}
                      className="rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </form>
                  {myAssets.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {myAssets.map((a) => (
                        <div
                          key={a.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-1 text-xs text-slate-300"
                        >
                          <span className="text-slate-500 capitalize">{a.type}</span>
                          <span className="font-medium text-white">{a.name}</span>
                          <button onClick={() => handleDeleteAsset(a.id)} className="text-slate-500 hover:text-red-400">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* MODE 4: MIX & MATCH */}
            {studioMode === 'mix' && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white mb-2">Avatar Decorations (12 Free Styles)</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {AVATAR_DECORATIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDecoration(d.id as any)}
                        className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          decoration === d.id
                            ? 'border-blue-500 bg-blue-600/20 text-white'
                            : 'border-white/10 bg-[#090B10] text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="font-medium">{d.label}</div>
                        <div className="text-[10px] text-slate-500">{d.category}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Profile Visual Overlay</label>
                    <select
                      value={effect}
                      onChange={(e) => setEffect(e.target.value as any)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="none">None</option>
                      <option value="aurora-drift">Aurora Drift</option>
                      <option value="grid-shimmer">Cobalt Radial Shimmer</option>
                      <option value="starfield">Starfield Dots</option>
                      <option value="neon-scan">Cyberpunk Neon Scan</option>
                      <option value="sakura-drift">Sakura Atmospheric Drift</option>
                      <option value="ember-glow">Ember Pulse Glow</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Background Pattern</label>
                    <select
                      value={themeConfig.patternEffect || 'none'}
                      onChange={(e) => setThemeConfig({ ...themeConfig, patternEffect: e.target.value as any })}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="none">None</option>
                      <option value="dots">Subtle Dot Matrix</option>
                      <option value="grid">Blueprint Grid</option>
                      <option value="diagonal">Diagonal Carbon</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Glow & Border Style</label>
                    <select
                      value={themeConfig.glowEffect || 'none'}
                      onChange={(e) => setThemeConfig({ ...themeConfig, glowEffect: e.target.value as any })}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="none">Standard Crisp Border</option>
                      <option value="soft">Soft Ambient Glow</option>
                      <option value="neon">Neon Frame Glow</option>
                      <option value="prism">Prism Halo</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Profile Card Layout</label>
                    <select
                      value={themeConfig.cardLayout || 'standard'}
                      onChange={(e) => setThemeConfig({ ...themeConfig, cardLayout: e.target.value as any })}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="standard">Standard Left-Aligned</option>
                      <option value="centered">Centered Showcase</option>
                      <option value="compact">Compact Header</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">Custom Status Message</label>
                    <input
                      type="text"
                      value={customStatus}
                      onChange={(e) => setCustomStatus(e.target.value)}
                      placeholder="Building across timezones"
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Clear Status After</label>
                    <select
                      value={statusExpiryMins}
                      onChange={(e) => setStatusExpiryMins(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="">Keep Until Changed</option>
                      <option value="30">30 minutes</option>
                      <option value="60">1 hour</option>
                      <option value="240">4 hours</option>
                      <option value="1440">24 hours</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Status Badge Style</label>
                    <select
                      value={themeConfig.statusStyle || 'subtle'}
                      onChange={(e) => setThemeConfig({ ...themeConfig, statusStyle: e.target.value as any })}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="subtle">Clean Text</option>
                      <option value="pill">Framed Tag</option>
                      <option value="accent">Accent Highlight</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Chat Background</label>
                    <select
                      value={chatBg}
                      onChange={(e) => setChatBg(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="default">Standard Slate</option>
                      <option value="obsidian">Deep Obsidian</option>
                      <option value="cobalt">Cobalt Gradient</option>
                      <option value="emerald">Emerald Mist</option>
                      <option value="horizon">Horizon Glow</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Message Layout</label>
                    <select
                      value={msgStyle}
                      onChange={(e) => setMsgStyle(e.target.value as any)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    >
                      <option value="cozy">Cozy</option>
                      <option value="compact">Compact</option>
                      <option value="minimal">Minimal</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-xs cursor-pointer">
                  <span className="text-slate-200">Enable Animated Effects & Rings</span>
                  <input
                    type="checkbox"
                    checked={animationsEnabled}
                    onChange={(e) => setAnimationsEnabled(e.target.checked)}
                    className="accent-blue-500"
                  />
                </label>

                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-white">Report Button Appearance</h4>
                      <p className="text-[11px] text-slate-400">Customise how the Report button looks and sits on profile cards.</p>
                    </div>
                    <ReportActionButton config={themeConfig.reportButton} compact />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Style</label>
                      <select
                        value={themeConfig.reportButton?.variant || 'outlined'}
                        onChange={(e) =>
                          setThemeConfig({
                            ...themeConfig,
                            reportButton: { ...(themeConfig.reportButton || {}), variant: e.target.value as any },
                          })
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="outlined">Outlined</option>
                        <option value="soft">Soft Tint</option>
                        <option value="solid">Solid Fill</option>
                        <option value="minimal">Minimal</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Position</label>
                      <select
                        value={themeConfig.reportButton?.placement || 'footer'}
                        onChange={(e) =>
                          setThemeConfig({
                            ...themeConfig,
                            reportButton: { ...(themeConfig.reportButton || {}), placement: e.target.value as any },
                          })
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="footer">Bottom Bar (Pinned)</option>
                        <option value="header">Top Actions Row</option>
                        <option value="both">Both Top & Bottom</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Button Colour</label>
                      <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-1">
                        <input
                          type="color"
                          value={themeConfig.reportButton?.color || '#EF4444'}
                          onChange={(e) =>
                            setThemeConfig({
                              ...themeConfig,
                              reportButton: { ...(themeConfig.reportButton || {}), color: e.target.value },
                            })
                          }
                          className="h-5 w-7 rounded border border-white/10 bg-transparent cursor-pointer"
                        />
                        <span className="font-mono text-[11px] text-slate-300">
                          {(themeConfig.reportButton?.color || '#EF4444').toUpperCase()}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Custom Label</label>
                      <input
                        type="text"
                        maxLength={24}
                        value={themeConfig.reportButton?.label ?? 'Report Account'}
                        onChange={(e) =>
                          setThemeConfig({
                            ...themeConfig,
                            reportButton: { ...(themeConfig.reportButton || {}), label: e.target.value },
                          })
                        }
                        placeholder="Report Account"
                        className="w-full rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <label className="flex items-center justify-between self-end rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-slate-200 cursor-pointer">
                      <span>Show Flag Icon</span>
                      <input
                        type="checkbox"
                        checked={themeConfig.reportButton?.showIcon !== false}
                        onChange={(e) =>
                          setThemeConfig({
                            ...themeConfig,
                            reportButton: { ...(themeConfig.reportButton || {}), showIcon: e.target.checked },
                          })
                        }
                        className="accent-blue-500"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Preview Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" /> Live Profile Preview
              </p>
              <button
                type="button"
                onClick={resetAppearance}
                disabled={saving}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>

            <ProfileCardSurface user={previewUser}>
              {currentUser.profile.bio && (
                <div className="mt-4 border-t border-white/10 pt-3">
                  <p className="text-xs leading-relaxed opacity-85">{currentUser.profile.bio}</p>
                </div>
              )}
            </ProfileCardSurface>

            <form onSubmit={handleSaveThemePreset} className="flex items-center gap-2">
              <input
                type="text"
                value={themeNameInput}
                onChange={(e) => setThemeNameInput(e.target.value)}
                placeholder="Save current look to library (e.g. Midnight Neon)..."
                className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white placeholder-slate-500"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-blue-400" /> Save Look
              </button>
            </form>

            {savedThemes.length > 0 && studioMode !== 'presets' && (
              <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
                <span>{savedThemes.length} saved {savedThemes.length === 1 ? 'look' : 'looks'} in your library</span>
                <button
                  type="button"
                  onClick={() => setStudioMode('presets')}
                  className="text-blue-400 hover:underline font-medium"
                >
                  View Saved Looks
                </button>
              </div>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-white/5"
              >
                Close
              </button>
              <button
                type="button"
                onClick={saveBoost}
                disabled={saving}
                className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {saving ? 'Saving Customisation...' : 'Save Relay Boost Settings'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {cropJob && (
        <ImageCropModal
          file={cropJob.file}
          mode={cropJob.mode}
          onClose={() => setCropJob(null)}
          onUploaded={async (url) => {
            const mode = cropJob.mode;
            setCropJob(null);
            if (mode === 'avatar') setAvatarUrl(url);
            else setBannerUrl(url);
            try {
              const payload = mode === 'avatar' ? { avatar_url: url } : { banner_url: url };
              const res = await api<{ user: AuthUser; themes?: SavedTheme[] }>('/auth/profile', {
                method: 'PATCH',
                body: JSON.stringify(payload),
              });
              onUserUpdated(res.user);
              if (res.themes) setSavedThemes(res.themes);
              setNotice(`Uploaded and saved your ${mode === 'avatar' ? 'profile picture' : 'profile banner'} permanently.`);
            } catch {
              setNotice(`Uploaded ${mode} image. Click "Save Relay Boost Settings" to persist permanently.`);
            }
          }}
        />
      )}
    </div>
  );
}
