import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  Clock,
  Compass,
  Copy,
  Edit3,
  EyeOff,
  FileClock,
  Globe,
  Plus,
  Shield,
  Trash2,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { api, uploadFile } from '../lib/api';
import { formatLocalizedDateTime } from '../lib/time';
import { ImageCropModal } from './ImageCropModal';
import type { AuthUser, Community, CommunityAuditLog, CommunityBan, CommunityCategory, CommunityMember, CommunityRole, Channel } from '../types';

const SERVER_TEMPLATE_OPTIONS = [
  { id: 'community', label: 'Community', desc: 'Announcements, general, introductions & voice' },
  { id: 'gaming', label: 'Gaming', desc: 'Squad lobbies, LFG, clips & dual voice rooms' },
  { id: 'friends', label: 'Friends', desc: 'Casual hangout, media & living room voice' },
  { id: 'anime', label: 'Anime', desc: 'Episodes, fan art & screening room voice' },
  { id: 'study', label: 'Study', desc: 'Resources, Q&A & Pomodoro focus rooms' },
  { id: 'creator', label: 'Creator', desc: 'Studio updates, showcase & creator stage' },
  { id: 'technology', label: 'Technology', desc: 'Engineering, debugging & pairing audio' },
  { id: 'private', label: 'Private group', desc: 'Invite-only space for close circles' },
  { id: 'scratch', label: 'Start from scratch', desc: 'Minimal general chat + voice room' },
];

const THEME_COLOR_SWATCHES = ['#3B82F6', '#0EA5E9', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899', '#EF4444'];

export function CreateCommunityModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (c: Community) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState('community');
  const [themeColor, setThemeColor] = useState('#3B82F6');
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>('public');
  const [welcome, setWelcome] = useState('Welcome to our server!');
  const [rules, setRules] = useState('1. Be respectful.\n2. Keep channels organized.');
  const [iconUrl, setIconUrl] = useState('');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleTemplateSelect = (id: string) => {
    setTemplate(id);
    if (id === 'private' || id === 'friends') {
      setVisibility('private');
    } else if (visibility === 'private') {
      setVisibility('public');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setErr('Server name must be at least 2 characters.');
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const res = await api<{ community: Community }>('/communities', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description,
          icon_url: iconUrl,
          template,
          theme_color: themeColor,
          visibility,
          is_discoverable: visibility === 'public',
          welcome_message: welcome,
          rules,
        }),
      });
      onCreated(res.community);
    } catch (e: any) {
      setErr(e.message || 'Failed to create server.');
    } finally {
      setLoading(false);
    }
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setUploadingIcon(true);
    try {
      const uploaded = await uploadFile(file);
      setIconUrl(uploaded.url);
    } catch (e: any) {
      setErr(e.message || 'Failed to upload server icon.');
    } finally {
      setUploadingIcon(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#10131C] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#0B0E15]">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Create a Server</h3>
            <p className="text-xs text-slate-400">Pick a starter template, upload an icon from your device, and invite members immediately.</p>
          </div>
          <button onClick={onClose} aria-label="Close create server modal" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {err && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{err}</div>}

          {/* Icon + Name row */}
          <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-white/10 bg-[#090B10] p-4">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/15 text-lg font-bold text-white" style={{ backgroundColor: iconUrl ? undefined : themeColor }}>
              {iconUrl ? (
                <img src={iconUrl} alt="Server icon preview" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
              ) : (
                <span>{(name.trim() || 'RL').slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div className="flex-1 w-full space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-blue-400" />
                  {uploadingIcon ? 'Uploading...' : iconUrl ? 'Change Icon' : 'Upload Server Icon'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                    onChange={handleIconUpload}
                    className="hidden"
                  />
                </label>
                {iconUrl && (
                  <button
                    type="button"
                    onClick={() => setIconUrl('')}
                    className="rounded-lg border border-white/10 px-2.5 py-2 text-xs text-slate-400 hover:text-red-300"
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">PNG, JPG, WEBP, GIF, or AVIF uploaded straight from your device.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Server Name</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={50}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Global Makers"
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Server Visibility</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'unlisted' | 'private')}
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="public">Public (Listed in Discovery)</option>
                <option value="unlisted">Unlisted (Invite code only, hidden from Discovery)</option>
                <option value="private">Private (Invite required)</option>
              </select>
            </div>
          </div>

          {/* Starter Templates */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">Choose a Server Template</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SERVER_TEMPLATE_OPTIONS.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleTemplateSelect(tpl.id)}
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    template === tpl.id
                      ? 'border-blue-500 bg-blue-600/15 text-white'
                      : 'border-white/10 bg-[#090B10] text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-semibold">{tpl.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{tpl.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Server Theme Colour</label>
            <div className="flex flex-wrap items-center gap-2.5">
              {THEME_COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setThemeColor(hex)}
                  aria-label={`Select server colour ${hex}`}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    themeColor === hex ? 'border-white scale-110' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <input
                type="color"
                value={themeColor}
                onChange={(e) => setThemeColor(e.target.value)}
                className="h-7 w-10 rounded border border-white/10 bg-[#090B10] cursor-pointer"
                title="Custom colour"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What brings people together here?"
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Welcome Message</label>
              <input
                type="text"
                value={welcome}
                onChange={(e) => setWelcome(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Server Rules</label>
              <input
                type="text"
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || uploadingIcon}
              className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {loading ? 'Creating Server...' : 'Create Server'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CommunitySettingsModal({
  community,
  currentUser,
  onClose,
  onUpdated,
  onLeft,
}: {
  community: Community;
  currentUser: AuthUser;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onLeft: () => void;
}) {
  const [tab, setTab] = useState<'overview' | 'channels' | 'roles' | 'members' | 'bans' | 'audit'>('overview');
  const [name, setName] = useState(community.name);
  const [description, setDescription] = useState(community.description);
  const [welcome, setWelcome] = useState(community.welcome_message);
  const [rules, setRules] = useState(community.rules);
  const [iconUrl, setIconUrl] = useState(community.icon_url || '');
  const [bannerUrl, setBannerUrl] = useState(community.banner_url || '');
  const [themeColor, setThemeColor] = useState(community.theme_color || '#3B82F6');
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>(
    community.visibility || (community.is_discoverable ? 'public' : 'private')
  );
  const [confirmRemoveDiscovery, setConfirmRemoveDiscovery] = useState(false);
  const [cropTask, setCropTask] = useState<{ file: File; mode: 'avatar' | 'banner' } | null>(null);
  const [copied, setCopied] = useState(false);

  const [newCatName, setNewCatName] = useState('');
  const [newChanName, setNewChanName] = useState('');
  const [newChanType, setNewChanType] = useState<'text' | 'voice' | 'announcement'>('text');
  const [newChanCat, setNewChanCat] = useState<string>('');
  const [editingChanId, setEditingChanId] = useState<number | null>(null);
  const [editChanName, setEditChanName] = useState('');
  const [editChanTopic, setEditChanTopic] = useState('');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editCatName, setEditCatName] = useState('');

  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [roles, setRoles] = useState<CommunityRole[]>(community.roles || []);
  const [bans, setBans] = useState<CommunityBan[]>([]);
  const [bansLoading, setBansLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<CommunityAuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditDenied, setAuditDenied] = useState<string | null>(null);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState('#3B82F6');
  const [newRolePerms, setNewRolePerms] = useState({
    manage_channels: false,
    manage_roles: false,
    kick_members: false,
    pin_messages: true,
    send_messages: true,
    manage_messages: false,
    connect_voice: true,
  });

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const isCommunityOwner = community.owner_id === currentUser.id || currentUser.role === 'owner';

  const myMember = members.find((m) => m.user_id === currentUser.id);
  const myRoles = roles.filter((r) => myMember?.role_ids?.includes(r.id));
  const canManageChannels = isCommunityOwner || myRoles.some((r) => r.permissions?.manage_channels);
  const canKickOrBan = isCommunityOwner || myRoles.some((r) => r.permissions?.kick_members);
  const canViewAudit =
    isCommunityOwner ||
    myRoles.some(
      (r) =>
        r.permissions?.manage_channels ||
        r.permissions?.manage_roles ||
        r.permissions?.kick_members ||
        r.permissions?.manage_messages
    );

  const loadMembers = async () => {
    try {
      const res = await api<{ members: CommunityMember[]; roles: CommunityRole[] }>(`/communities/${community.id}/members`);
      setMembers(res.members);
      setRoles(res.roles);
    } catch {}
  };

  const loadBans = async () => {
    setBansLoading(true);
    try {
      const res = await api<{ bans: CommunityBan[] }>(`/communities/${community.id}/bans`);
      setBans(res.bans || []);
    } catch {
      setBans([]);
    } finally {
      setBansLoading(false);
    }
  };

  const loadAuditLogs = async () => {
    setAuditLoading(true);
    setAuditDenied(null);
    try {
      const res = await api<{ logs: CommunityAuditLog[] }>(`/communities/${community.id}/audit-logs`);
      setAuditLogs(res.logs || []);
    } catch (e: any) {
      setAuditDenied(e.message || 'Unable to load community audit logs.');
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, [community.id]);

  useEffect(() => {
    setName(community.name);
    setDescription(community.description);
    setWelcome(community.welcome_message);
    setRules(community.rules);
    setIconUrl(community.icon_url || '');
    setBannerUrl(community.banner_url || '');
    setThemeColor(community.theme_color || '#3B82F6');
    setVisibility(community.visibility || (community.is_discoverable ? 'public' : 'private'));
  }, [community]);

  useEffect(() => {
    if (tab === 'audit') {
      loadAuditLogs();
    } else if (tab === 'bans') {
      loadBans();
    }
  }, [tab, community.id]);

  const saveOverview = async (overrides?: { visibility?: 'public' | 'unlisted' | 'private'; icon_url?: string; banner_url?: string }) => {
    setMsg(null);
    const nextVis = overrides?.visibility ?? visibility;
    try {
      await api(`/communities/${community.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          description,
          welcome_message: welcome,
          rules,
          icon_url: overrides?.icon_url ?? iconUrl,
          banner_url: overrides?.banner_url ?? bannerUrl,
          theme_color: themeColor,
          visibility: nextVis,
          is_discoverable: nextVis === 'public',
        }),
      });
      setVisibility(nextVis);
      setConfirmRemoveDiscovery(false);
      await onUpdated();
      setMsg({
        type: 'ok',
        text:
          overrides?.visibility === 'private'
            ? 'Server removed from Discovery.'
            : overrides?.visibility === 'public'
            ? 'Server restored to public Discovery.'
            : 'Community settings updated.',
      });
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api(`/communities/${community.id}/categories`, {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      setNewCatName('');
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const saveCategoryRename = async (catId: number) => {
    if (!editCatName.trim()) return;
    try {
      await api(`/communities/${community.id}/categories/${catId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editCatName.trim() }),
      });
      setEditingCatId(null);
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const moveCategory = async (catIndex: number, dir: -1 | 1) => {
    const cats = [...(community.categories || [])];
    const target = catIndex + dir;
    if (target < 0 || target >= cats.length) return;
    const [item] = cats.splice(catIndex, 1);
    cats.splice(target, 0, item);
    try {
      await api(`/communities/${community.id}/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ categoryIds: cats.map((c) => c.id) }),
      });
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const addChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChanName.trim()) return;
    try {
      await api(`/communities/${community.id}/channels`, {
        method: 'POST',
        body: JSON.stringify({
          name: newChanName.trim(),
          type: newChanType,
          categoryId: newChanCat ? Number(newChanCat) : community.categories?.[0]?.id || null,
        }),
      });
      setNewChanName('');
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const saveChannelEdit = async (chId: number) => {
    if (!editChanName.trim()) return;
    try {
      await api(`/channels/${chId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editChanName.trim(), topic: editChanTopic }),
      });
      setEditingChanId(null);
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const moveChannelInList = async (list: Channel[], index: number, dir: -1 | 1) => {
    const next = [...list];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    try {
      await api(`/communities/${community.id}/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({
          channelOrders: next.map((c, idx) => ({ id: c.id, category_id: c.category_id, position: idx })),
        }),
      });
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const deleteChannel = async (chId: number) => {
    try {
      await api(`/communities/${community.id}/channels/${chId}`, { method: 'DELETE' });
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const createRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    try {
      await api(`/communities/${community.id}/roles`, {
        method: 'POST',
        body: JSON.stringify({
          name: newRoleName.trim(),
          color: newRoleColor,
          position: roles.length * 5 + 5,
          permissions: newRolePerms,
        }),
      });
      setNewRoleName('');
      await loadMembers();
      await onUpdated();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const toggleMemberRole = async (member: CommunityMember, roleId: number) => {
    const has = member.role_ids.includes(roleId);
    const next = has ? member.role_ids.filter((id) => id !== roleId) : [...member.role_ids, roleId];
    try {
      await api(`/communities/${community.id}/members/${member.user_id}/roles`, {
        method: 'POST',
        body: JSON.stringify({ roleIds: next }),
      });
      await loadMembers();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const kickMember = async (uid: number) => {
    try {
      await api(`/communities/${community.id}/kick`, {
        method: 'POST',
        body: JSON.stringify({ userId: uid, reason: 'Removed from community settings' }),
      });
      await loadMembers();
      await onUpdated();
      setMsg({ type: 'ok', text: 'Member removed from server.' });
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const timeoutMember = async (uid: number, minutes = 10) => {
    try {
      await api(`/communities/${community.id}/timeout`, {
        method: 'POST',
        body: JSON.stringify({ userId: uid, minutes, reason: `Timed out for ${minutes} minutes` }),
      });
      await loadMembers();
      setMsg({ type: 'ok', text: `Member timed out for ${minutes} minutes.` });
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const banMember = async (uid: number) => {
    try {
      await api(`/communities/${community.id}/ban`, {
        method: 'POST',
        body: JSON.stringify({ userId: uid, reason: 'Banned by server staff' }),
      });
      await loadMembers();
      await loadBans();
      await onUpdated();
      setMsg({ type: 'ok', text: 'Member banned from server.' });
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const unbanMember = async (uid: number) => {
    try {
      await api(`/communities/${community.id}/bans/${uid}`, { method: 'DELETE' });
      await loadBans();
      setMsg({ type: 'ok', text: 'User unbanned from server.' });
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const leaveCommunity = async () => {
    try {
      await api(`/communities/${community.id}/leave`, { method: 'POST' });
      onLeft();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const categoriesList: CommunityCategory[] = community.categories || [];
  const allChannels: Channel[] = community.channels || [];
  const uncategorizedChannels = allChannels.filter(
    (ch) => !ch.category_id || !categoriesList.some((cat) => cat.id === ch.category_id)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#10131C]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h3 className="font-display text-base font-bold text-white">{community.name} · Settings & Invite</h3>
            <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
              <span>Invite Code:</span>
              <code className="text-blue-300">{community.invite_code}</code>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(community.invite_code);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
              >
                <Copy className="w-3 h-3" /> {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-white/10 px-6 py-2 bg-[#0B0D14]">
          {(['overview', 'channels', 'roles', 'members', ...(canKickOrBan ? ['bans'] : []), ...(canViewAudit ? ['audit'] : [])] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t as any)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                tab === t ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t === 'audit' ? 'Audit Log' : t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {msg && (
            <div
              className={`rounded-lg border p-3 text-xs ${
                msg.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {msg.text}
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-5">
              {/* Banner + Icon Visual Editor */}
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#090B10]">
                <div className="relative h-32 w-full bg-slate-900">
                  {bannerUrl ? (
                    <img src={bannerUrl} alt="Server banner" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full" style={{ background: `linear-gradient(135deg, ${themeColor}55, #090B10)` }} />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#090B10] via-transparent to-transparent" />
                  {isCommunityOwner && (
                    <div className="absolute right-3 top-3 flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/70 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/90 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-blue-400" />
                        Upload Banner
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) setCropTask({ file: f, mode: 'banner' });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {bannerUrl && (
                        <button
                          type="button"
                          onClick={() => setBannerUrl('')}
                          className="rounded-lg border border-white/15 bg-black/70 px-2.5 py-1.5 text-xs text-slate-300 hover:text-red-300"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 px-4 pb-4 -mt-7 relative">
                  <div className="flex items-end gap-3">
                    <div
                      className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border-4 border-[#090B10] text-lg font-bold text-white shadow-lg"
                      style={{ backgroundColor: iconUrl ? undefined : themeColor }}
                    >
                      {iconUrl ? (
                        <img src={iconUrl} alt={name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                      ) : (
                        <span>{(name || 'RL').slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="pb-1">
                      <div className="text-sm font-semibold text-white">{name || community.name}</div>
                      <div className="text-[11px] text-slate-400">
                        Visibility: <span className="capitalize text-slate-200">{visibility}</span> · {community.member_count || 0} members
                      </div>
                    </div>
                  </div>
                  {isCommunityOwner && (
                    <div className="flex items-center gap-2 pt-4 sm:pt-0">
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-blue-400" />
                        Upload Icon
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) setCropTask({ file: f, mode: 'avatar' });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {iconUrl && (
                        <button
                          type="button"
                          onClick={() => setIconUrl('')}
                          className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-400 hover:text-red-300"
                        >
                          Remove Icon
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Community Name</label>
                  <input
                    type="text"
                    disabled={!isCommunityOwner}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Server Theme Colour</label>
                  <div className="flex items-center gap-2">
                    {THEME_COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={!isCommunityOwner}
                        onClick={() => setThemeColor(hex)}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          themeColor === hex ? 'border-white scale-110' : 'border-transparent opacity-80'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Description</label>
                <textarea
                  rows={2}
                  disabled={!isCommunityOwner}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Welcome Message</label>
                  <input
                    type="text"
                    disabled={!isCommunityOwner}
                    value={welcome}
                    onChange={(e) => setWelcome(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Community Rules</label>
                  <textarea
                    rows={2}
                    disabled={!isCommunityOwner}
                    value={rules}
                    onChange={(e) => setRules(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Discovery & Visibility Controls */}
              {isCommunityOwner && (
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        {visibility === 'public' ? (
                          <Globe className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-slate-400" />
                        )}
                        <span>Discovery & Visibility</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Public servers appear in Community Discovery. Unlisted or Private servers remain hidden and only accept invites.
                      </p>
                    </div>
                    <select
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as 'public' | 'unlisted' | 'private')}
                      className="rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="public">Public (Listed in Discovery)</option>
                      <option value="unlisted">Unlisted (Invite code works, hidden)</option>
                      <option value="private">Private (Invite required, hidden)</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
                    {visibility === 'public' ? (
                      confirmRemoveDiscovery ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-amber-300">Hide this server from Discovery right away?</span>
                          <button
                            type="button"
                            onClick={() => saveOverview({ visibility: 'private' })}
                            className="rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-500"
                          >
                            Confirm Remove from Discovery
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveDiscovery(false)}
                            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-300 hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveDiscovery(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                        >
                          <EyeOff className="w-3.5 h-3.5" /> Remove Server from Discovery
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => saveOverview({ visibility: 'public' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
                      >
                        <Compass className="w-3.5 h-3.5" /> Restore Server to Discovery
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                {isCommunityOwner ? (
                  <button
                    onClick={() => saveOverview()}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Save Community Settings
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Viewing community details</span>
                )}
                {community.owner_id !== currentUser.id && (
                  <button
                    onClick={leaveCommunity}
                    className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300 hover:bg-red-500/20"
                  >
                    Leave Community
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'channels' && (
            <div className="space-y-5">
              {canManageChannels && (
                <>
                  <form onSubmit={addCategory} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="New category name..."
                      className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    />
                    <button type="submit" className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10">
                      Add Category
                    </button>
                  </form>

                  <form onSubmit={addChannel} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={newChanName}
                      onChange={(e) => setNewChanName(e.target.value)}
                      placeholder="Channel name..."
                      className="rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={newChanType}
                      onChange={(e) => setNewChanType(e.target.value as any)}
                      className="rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="text">Text Channel</option>
                      <option value="voice">Voice Room</option>
                      <option value="announcement">Announcement</option>
                    </select>
                    <select
                      value={newChanCat}
                      onChange={(e) => setNewChanCat(e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-white"
                    >
                      {categoriesList.map((cat) => (
                        <option key={cat.id} value={cat.id}>{cat.name}</option>
                      ))}
                    </select>
                    <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500">
                      <Plus className="w-3.5 h-3.5" /> Create Channel
                    </button>
                  </form>
                </>
              )}

              <div className="space-y-4">
                {categoriesList.map((cat, catIdx) => {
                  const catChannels = allChannels.filter((ch) => ch.category_id === cat.id);
                  return (
                    <div key={cat.id} className="rounded-xl border border-white/10 bg-[#090B10] overflow-hidden">
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0D1018] px-4 py-2.5">
                        {editingCatId === cat.id ? (
                          <div className="flex flex-1 items-center gap-2">
                            <input
                              type="text"
                              value={editCatName}
                              onChange={(e) => setEditCatName(e.target.value)}
                              className="flex-1 rounded border border-blue-500/40 bg-[#090B10] px-2.5 py-1 text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => saveCategoryRename(cat.id)}
                              className="rounded bg-blue-600 px-2.5 py-1 text-[11px] text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatId(null)}
                              className="text-[11px] text-slate-400 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-200">{cat.name}</span>
                            <span className="text-[11px] text-slate-500">({catChannels.length})</span>
                          </div>
                        )}
                        {canManageChannels && editingCatId !== cat.id && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={catIdx === 0}
                              onClick={() => moveCategory(catIdx, -1)}
                              title="Move category up"
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={catIdx === categoriesList.length - 1}
                              onClick={() => moveCategory(catIdx, 1)}
                              title="Move category down"
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCatId(cat.id);
                                setEditCatName(cat.name);
                              }}
                              title="Rename category"
                              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="divide-y divide-white/5 px-4">
                        {catChannels.length === 0 ? (
                          <div className="py-3 text-[11px] text-slate-500">No channels in this category.</div>
                        ) : (
                          catChannels.map((ch, chIdx) => (
                            <div key={ch.id} className="py-2.5 text-xs">
                              {editingChanId === ch.id ? (
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                  <input
                                    type="text"
                                    value={editChanName}
                                    onChange={(e) => setEditChanName(e.target.value)}
                                    placeholder="Channel name"
                                    className="sm:w-44 rounded border border-blue-500/40 bg-[#10131C] px-2.5 py-1 text-xs text-white focus:outline-none"
                                  />
                                  <input
                                    type="text"
                                    value={editChanTopic}
                                    onChange={(e) => setEditChanTopic(e.target.value)}
                                    placeholder="Channel topic..."
                                    className="flex-1 rounded border border-white/10 bg-[#10131C] px-2.5 py-1 text-xs text-white focus:outline-none"
                                  />
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => saveChannelEdit(ch.id)}
                                      className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] text-white"
                                    >
                                      <Check className="w-3 h-3" /> Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingChanId(null)}
                                      className="rounded border border-white/10 px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="font-medium text-white">#{ch.name}</span>
                                    <span className="ml-2 text-slate-500 capitalize">({ch.type})</span>
                                    {ch.topic && <span className="ml-2 text-slate-400 truncate">· {ch.topic}</span>}
                                  </div>
                                  {canManageChannels && (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={chIdx === 0}
                                        onClick={() => moveChannelInList(catChannels, chIdx, -1)}
                                        title="Move channel up"
                                        className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white disabled:opacity-30"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={chIdx === catChannels.length - 1}
                                        onClick={() => moveChannelInList(catChannels, chIdx, 1)}
                                        title="Move channel down"
                                        className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white disabled:opacity-30"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingChanId(ch.id);
                                          setEditChanName(ch.name);
                                          setEditChanTopic(ch.topic || '');
                                        }}
                                        title="Rename or edit topic"
                                        className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteChannel(ch.id)}
                                        title="Delete channel"
                                        className="rounded p-1 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}

                {uncategorizedChannels.length > 0 && (
                  <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#090B10] px-4">
                    {uncategorizedChannels.map((ch) => (
                      <div key={ch.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <span className="font-medium text-white">#{ch.name}</span>
                          <span className="ml-2 text-slate-500 capitalize">({ch.type})</span>
                        </div>
                        {canManageChannels && (
                          <button onClick={() => deleteChannel(ch.id)} className="text-slate-500 hover:text-red-400">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'roles' && (
            <div className="space-y-5">
              <form onSubmit={createRole} className="rounded-xl border border-white/10 bg-[#090B10] p-4 space-y-3">
                <h4 className="text-xs font-semibold text-white">Create Community Role</h4>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="Role name (e.g. Host)"
                    className="flex-1 rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    type="color"
                    value={newRoleColor}
                    onChange={(e) => setNewRoleColor(e.target.value)}
                    className="h-8 w-10 rounded border border-white/10 bg-[#10131C] cursor-pointer"
                  />
                  <button type="submit" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-500">
                    Add Role
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-300">
                  {Object.entries(newRolePerms).map(([k, val]) => (
                    <label key={k} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={val}
                        onChange={() => setNewRolePerms((p) => ({ ...p, [k]: !val }))}
                        className="accent-blue-500"
                      />
                      <span className="capitalize">{k.replace(/_/g, ' ')}</span>
                    </label>
                  ))}
                </div>
              </form>

              <div className="space-y-2">
                {roles.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-4 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <Shield className="w-3.5 h-3.5" style={{ color: r.color }} />
                      <span className="font-semibold" style={{ color: r.color }}>{r.name}</span>
                    </div>
                    <span className="text-slate-500 font-mono">Hierarchy #{r.position}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'members' && (
            <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#090B10] px-4">
              {members.map((m) => (
                <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-white">{m.user.profile.display_name} (@{m.user.username})</div>
                    <div className="text-slate-500">
                      {community.owner_id === m.user_id ? 'Community Owner' : m.top_role?.name || 'Member'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {roles.map((r) => {
                      const active = m.role_ids.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          onClick={() => toggleMemberRole(m, r.id)}
                          className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                            active ? 'border-blue-500 bg-blue-600/20 text-white' : 'border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          {r.name}
                        </button>
                      );
                    })}
                    {canKickOrBan && m.user_id !== community.owner_id && m.user_id !== currentUser.id && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => timeoutMember(m.user_id, 10)}
                          title="Timeout 10m"
                          className="rounded p-1.5 text-slate-400 hover:bg-amber-500/20 hover:text-amber-300"
                        >
                          <Clock className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => kickMember(m.user_id)}
                          title="Kick member"
                          className="rounded p-1.5 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => banMember(m.user_id)}
                          title="Ban from community"
                          className="rounded p-1.5 text-slate-400 hover:bg-red-600/25 hover:text-red-300"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'bans' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Ban className="w-4 h-4 text-red-400" />
                  <span>Community Bans ({bans.length})</span>
                </div>
                <button
                  type="button"
                  onClick={loadBans}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  Refresh
                </button>
              </div>
              {bansLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading banned users...</div>
              ) : bans.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-6 text-center text-xs text-slate-400">
                  No users are banned from this community.
                </div>
              ) : (
                <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#090B10] px-4">
                  {bans.map((b) => (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div>
                        <div className="font-semibold text-white">
                          {b.display_name || b.username} <span className="text-slate-400">@{b.username}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Reason: {b.reason || 'No reason provided'} · By @{b.moderator_username || 'staff'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => unbanMember(b.user_id)}
                        className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'audit' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <FileClock className="w-4 h-4 text-blue-400" />
                  <span>Community Audit Log</span>
                </div>
                <button
                  type="button"
                  onClick={loadAuditLogs}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  Refresh
                </button>
              </div>

              {auditDenied ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">{auditDenied}</div>
              ) : auditLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading audit history...</div>
              ) : auditLogs.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#090B10] p-6 text-center text-xs text-slate-400">
                  No community actions recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#090B10] px-4">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-200">
                          <span className="font-semibold text-white">
                            {log.actor_display_name || (log.actor_username ? `@${log.actor_username}` : 'System')}
                          </span>
                          <span className="text-blue-300 font-mono text-[11px]">{log.action.replace(/_/g, ' ')}</span>
                          {log.target_username && (
                            <span className="text-slate-300">
                              → {log.target_display_name || `@${log.target_username}`}
                            </span>
                          )}
                        </div>
                        {log.reason && <p className="text-[11px] text-slate-400">{log.reason}</p>}
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500">
                        {formatLocalizedDateTime(log.created_at, currentUser.timezone, currentUser.locale, {
                          locale: currentUser.locale,
                          dateFormat: currentUser.profile.date_format,
                          timeFormat: currentUser.profile.time_format,
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {cropTask && (
        <ImageCropModal
          file={cropTask.file}
          mode={cropTask.mode}
          onClose={() => setCropTask(null)}
          onUploaded={(url) => {
            if (cropTask.mode === 'avatar') setIconUrl(url);
            else setBannerUrl(url);
            setCropTask(null);
          }}
        />
      )}
    </div>
  );
}
