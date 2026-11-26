import { Router } from 'express';
import { db } from '../db.ts';
import {
  AuthenticatedRequest,
  generateToken,
  hasModPermission,
  hydratePublicUser,
  isValidSafeUrl,
  requireActiveAccount,
  requireAuth,
} from '../auth.ts';
import { realtimeHub } from '../ws.ts';

const router = Router();

export function getMemberPerms(communityId: number, userId: number, userRole: string) {
  const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(communityId) as { owner_id: number | null } | undefined;
  if (!comm) return null;
  if (comm.owner_id === userId || userRole === 'owner') {
    return {
      isOwner: true,
      manage_channels: true,
      manage_roles: true,
      kick_members: true,
      pin_messages: true,
      send_messages: true,
      manage_messages: true,
      connect_voice: true,
    };
  }
  const roles = db.prepare(`
    SELECT cr.permissions_json FROM community_roles cr
    JOIN community_member_roles cmr ON cmr.role_id = cr.id
    WHERE cmr.community_id = ? AND cmr.user_id = ?
  `).all(communityId, userId) as { permissions_json: string }[];

  const agg = {
    isOwner: false,
    manage_channels: false,
    manage_roles: false,
    kick_members: false,
    pin_messages: false,
    send_messages: true,
    manage_messages: false,
    connect_voice: true,
  };
  for (const r of roles) {
    const p = JSON.parse(r.permissions_json || '{}');
    for (const k of Object.keys(p)) {
      if (p[k] === true && k in agg) (agg as any)[k] = true;
    }
  }
  return agg;
}

export function logCommunityAudit(params: {
  communityId: number;
  actorId?: number | null;
  targetUserId?: number | null;
  action: string;
  reason?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    db.prepare(`
      INSERT INTO community_audit_logs (community_id, actor_id, target_user_id, action, reason, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      params.communityId,
      params.actorId ?? null,
      params.targetUserId ?? null,
      params.action,
      params.reason ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null
    );
  } catch {}
}

function hydrateCommunity(c: any, meId: number) {
  const categories = db.prepare(`SELECT * FROM community_categories WHERE community_id = ? ORDER BY position ASC, id ASC`).all(c.id);
  const channels = db.prepare(`SELECT * FROM channels WHERE community_id = ? ORDER BY position ASC, id ASC`).all(c.id);
  const rawRoles = db.prepare(`SELECT * FROM community_roles WHERE community_id = ? ORDER BY position DESC, id ASC`).all(c.id) as any[];
  const roles = rawRoles.map((r) => ({
    ...r,
    permissions: JSON.parse(r.permissions_json || '{}'),
  }));
  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM community_members WHERE community_id = ?`).get(c.id) as { cnt: number };
  const isMember = Boolean(db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(c.id, meId));
  return {
    ...c,
    member_count: countRow.cnt,
    is_member: isMember,
    categories,
    channels,
    roles,
  };
}

router.get('/communities', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const rows = db.prepare(`
    SELECT c.* FROM communities c
    JOIN community_members cm ON cm.community_id = c.id
    WHERE cm.user_id = ?
    ORDER BY c.id ASC
  `).all(me) as any[];

  res.json({ communities: rows.map((c) => hydrateCommunity(c, me)) });
});

const SERVER_TEMPLATES: Record<
  string,
  {
    categories: { name: string; channels: { name: string; topic: string; type: 'text' | 'voice' | 'announcement' }[] }[];
  }
> = {
  gaming: {
    categories: [
      {
        name: 'Lobby & News',
        channels: [
          { name: 'announcements', topic: 'Patch notes, tournaments, and squad updates', type: 'announcement' },
          { name: 'general', topic: 'General squad chat and matchmaking', type: 'text' },
          { name: 'looking-for-group', topic: 'Find teammates across games and regions', type: 'text' },
          { name: 'clips-and-highlights', topic: 'Share screenshots and best moments', type: 'text' },
        ],
      },
      {
        name: 'Voice Squads',
        channels: [
          { name: 'Squad Voice 1', topic: 'Main squad lobby', type: 'voice' },
          { name: 'Squad Voice 2', topic: 'Co-op & ranked comms', type: 'voice' },
        ],
      },
    ],
  },
  friends: {
    categories: [
      {
        name: 'Hangout',
        channels: [
          { name: 'general', topic: 'Daily catch-ups and life updates', type: 'text' },
          { name: 'media-and-memes', topic: 'Photos, GIFs, and funny moments', type: 'text' },
          { name: 'plans-and-events', topic: 'Coordinate hangouts and watch parties', type: 'text' },
        ],
      },
      {
        name: 'Voice Lounge',
        channels: [{ name: 'Living Room', topic: 'Drop in anytime to talk', type: 'voice' }],
      },
    ],
  },
  anime: {
    categories: [
      {
        name: 'Episodes & Discussion',
        channels: [
          { name: 'announcements', topic: 'Watch party schedule and seasonal picks', type: 'announcement' },
          { name: 'general', topic: 'Anime & manga chat', type: 'text' },
          { name: 'seasonal-episodes', topic: 'Weekly episode reactions', type: 'text' },
          { name: 'fan-art-and-edits', topic: 'Artwork, AMVs, and recommendations', type: 'text' },
        ],
      },
      {
        name: 'Watch Lounge',
        channels: [{ name: 'Screening Room', topic: 'Live watch-along voice room', type: 'voice' }],
      },
    ],
  },
  study: {
    categories: [
      {
        name: 'Study Hub',
        channels: [
          { name: 'announcements', topic: 'Study sprints and group goals', type: 'announcement' },
          { name: 'general', topic: 'Introduce what you are studying', type: 'text' },
          { name: 'resources-and-notes', topic: 'Share helpful guides, flashcards, and links', type: 'text' },
          { name: 'q-and-a', topic: 'Ask questions and help peers', type: 'text' },
        ],
      },
      {
        name: 'Focus Rooms',
        channels: [
          { name: 'Pomodoro Silent Room', topic: 'Co-study silently with accountability', type: 'voice' },
          { name: 'Group Discussion', topic: 'Active tutoring and review', type: 'voice' },
        ],
      },
    ],
  },
  creator: {
    categories: [
      {
        name: 'Studio',
        channels: [
          { name: 'announcements', topic: 'New releases, streams, and schedules', type: 'announcement' },
          { name: 'general', topic: 'Community chat', type: 'text' },
          { name: 'showcase', topic: 'Share creations and feedback', type: 'text' },
        ],
      },
      {
        name: 'Live Stage',
        channels: [{ name: 'Creator Lounge', topic: 'Backstage and community Q&A', type: 'voice' }],
      },
    ],
  },
  technology: {
    categories: [
      {
        name: 'Engineering',
        channels: [
          { name: 'announcements', topic: 'Release notes and tech briefings', type: 'announcement' },
          { name: 'general', topic: 'Software, hardware, and systems chat', type: 'text' },
          { name: 'help-and-debugging', topic: 'Code reviews and troubleshooting', type: 'text' },
          { name: 'projects-showcase', topic: 'Show what you built', type: 'text' },
        ],
      },
      {
        name: 'Pairing Audio',
        channels: [{ name: 'Pair Programming', topic: 'Live collaboration voice room', type: 'voice' }],
      },
    ],
  },
  private: {
    categories: [
      {
        name: 'Private Space',
        channels: [
          { name: 'general', topic: 'Private group conversation', type: 'text' },
          { name: 'shared-files', topic: 'Pinned notes and uploads', type: 'text' },
        ],
      },
      {
        name: 'Private Voice',
        channels: [{ name: 'Voice Call', topic: 'Private voice room', type: 'voice' }],
      },
    ],
  },
  scratch: {
    categories: [
      {
        name: 'Text Channels',
        channels: [{ name: 'general', topic: 'General chat', type: 'text' }],
      },
      {
        name: 'Voice Rooms',
        channels: [{ name: 'Voice', topic: 'Open voice room', type: 'voice' }],
      },
    ],
  },
  community: {
    categories: [
      {
        name: 'Text Channels',
        channels: [
          { name: 'announcements', topic: 'Community updates and highlights', type: 'announcement' },
          { name: 'general', topic: 'General community chat', type: 'text' },
          { name: 'introductions', topic: 'Say hello to fellow members', type: 'text' },
        ],
      },
      {
        name: 'Voice Rooms',
        channels: [{ name: 'Voice Lounge', topic: 'Open voice channel', type: 'voice' }],
      },
    ],
  },
};

router.get('/communities/discover', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rows = db.prepare(`
    SELECT * FROM communities
    WHERE is_discoverable = 1 AND visibility = 'public' AND (name LIKE ? OR description LIKE ?)
    ORDER BY id ASC
  `).all(`%${q}%`, `%${q}%`) as any[];

  res.json({ communities: rows.map((c) => hydrateCommunity(c, me)) });
});

router.post('/communities', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const { name, description, icon_url, banner_url, welcome_message, rules, is_discoverable, visibility, template, theme_color } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Server name must be at least 2 characters.' });
  }
  if (icon_url && !isValidSafeUrl(icon_url)) {
    return res.status(400).json({ error: 'Invalid icon URL.' });
  }
  if (banner_url && !isValidSafeUrl(banner_url)) {
    return res.status(400).json({ error: 'Invalid banner URL.' });
  }

  const cleanTemplate = typeof template === 'string' && template in SERVER_TEMPLATES ? template : 'community';
  const templateDef = SERVER_TEMPLATES[cleanTemplate];
  const cleanColor = typeof theme_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(theme_color) ? theme_color : '#3B82F6';
  const cleanVisibility: 'public' | 'unlisted' | 'private' =
    visibility === 'public' || visibility === 'unlisted' || visibility === 'private'
      ? visibility
      : cleanTemplate === 'private' || is_discoverable === false
        ? 'private'
        : 'public';
  const discoverableFlag = cleanVisibility === 'public' ? 1 : 0;

  const inviteCode = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 14) || 'relay'}-${generateToken(3)}`;

  const communityId = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO communities (name, description, icon_url, banner_url, owner_id, welcome_message, rules, is_discoverable, visibility, template, theme_color, invite_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      name.trim().slice(0, 50),
      typeof description === 'string' ? description.trim().slice(0, 300) : '',
      typeof icon_url === 'string' ? icon_url.trim() : '',
      typeof banner_url === 'string' && banner_url.trim() ? banner_url.trim() : '/src/assets/images/relay_banner_horizon_1795682020091.jpg',
      me,
      typeof welcome_message === 'string' && welcome_message.trim() ? welcome_message.trim().slice(0, 300) : 'Welcome to our community!',
      typeof rules === 'string' && rules.trim() ? rules.trim().slice(0, 1000) : 'Be respectful and follow platform guidelines.',
      discoverableFlag,
      cleanVisibility,
      cleanTemplate,
      cleanColor,
      inviteCode
    );
    const cid = info.lastInsertRowid as number;

    templateDef.categories.forEach((cat, catIdx) => {
      const catId = db
        .prepare(`INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)`)
        .run(cid, cat.name, catIdx).lastInsertRowid as number;
      cat.channels.forEach((ch, chIdx) => {
        db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
          cid,
          catId,
          ch.name,
          ch.topic,
          ch.type,
          chIdx
        );
      });
    });

    const roleMember = db.prepare(`
      INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
      VALUES (?, 'Member', '#94A3B8', 0, ?, 1)
    `).run(cid, JSON.stringify({
      manage_channels: false, manage_roles: false, kick_members: false,
      pin_messages: false, send_messages: true, manage_messages: false, connect_voice: true
    })).lastInsertRowid as number;

    db.prepare(`
      INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
      VALUES (?, 'Moderator', '#6366F1', 50, ?, 0)
    `).run(cid, JSON.stringify({
      manage_channels: false, manage_roles: false, kick_members: true,
      pin_messages: true, send_messages: true, manage_messages: true, connect_voice: true
    }));

    const roleAdmin = db.prepare(`
      INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
      VALUES (?, 'Server Admin', ?, 100, ?, 0)
    `).run(cid, cleanColor, JSON.stringify({
      manage_channels: true, manage_roles: true, kick_members: true,
      pin_messages: true, send_messages: true, manage_messages: true, connect_voice: true
    })).lastInsertRowid as number;

    db.prepare(`INSERT INTO community_members (community_id, user_id) VALUES (?, ?)`).run(cid, me);
    db.prepare(`INSERT INTO community_member_roles (community_id, user_id, role_id) VALUES (?, ?, ?)`).run(cid, me, roleMember);
    db.prepare(`INSERT INTO community_member_roles (community_id, user_id, role_id) VALUES (?, ?, ?)`).run(cid, me, roleAdmin);
    return cid;
  })();

  const created = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(communityId);
  res.status(201).json({ community: hydrateCommunity(created, me) });
});

router.post('/communities/join', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const { communityId, inviteCode } = req.body || {};
  let comm: any;
  let viaInvite = false;
  if (typeof inviteCode === 'string' && inviteCode.trim()) {
    comm = db.prepare(`SELECT * FROM communities WHERE invite_code = ?`).get(inviteCode.trim());
    viaInvite = true;
  } else if (communityId) {
    comm = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(Number(communityId));
  }
  if (!comm) return res.status(404).json({ error: 'Community or invite code not found.' });
  const isBanned = db.prepare(`SELECT 1 FROM community_bans WHERE community_id = ? AND user_id = ?`).get(comm.id, me);
  if (isBanned) {
    return res.status(403).json({ error: 'You are banned from this community.' });
  }
  if (!viaInvite && comm.visibility === 'private') {
    return res.status(403).json({ error: 'This server is private and requires an invite code.' });
  }

  db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?)`).run(comm.id, me);
    const defRole = db.prepare(`SELECT id FROM community_roles WHERE community_id = ? AND is_default = 1 LIMIT 1`).get(comm.id) as { id: number } | undefined;
    if (defRole) {
      db.prepare(`INSERT OR IGNORE INTO community_member_roles (community_id, user_id, role_id) VALUES (?, ?, ?)`).run(comm.id, me, defRole.id);
    }
  })();

  res.json({ community: hydrateCommunity(comm, me) });
});

router.post('/communities/:id/leave', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const me = req.authUser!.id;
  const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(cid) as { owner_id: number | null } | undefined;
  if (!comm) return res.status(404).json({ error: 'Community not found.' });
  if (comm.owner_id === me) {
    return res.status(400).json({ error: 'Community owners cannot leave without transferring ownership or deleting the community.' });
  }
  db.prepare(`DELETE FROM community_member_roles WHERE community_id = ? AND user_id = ?`).run(cid, me);
  db.prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`).run(cid, me);
  res.json({ ok: true });
});

router.patch('/communities/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const me = req.authUser!;
  const comm = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(cid) as any;
  if (!comm) return res.status(404).json({ error: 'Community not found.' });

  const canManage = comm.owner_id === me.id || hasModPermission(me, 'can_manage_communities');
  if (!canManage) return res.status(403).json({ error: 'Only the community owner or authorised staff can edit community settings.' });

  const b = req.body || {};
  if (b.icon_url && !isValidSafeUrl(b.icon_url)) return res.status(400).json({ error: 'Invalid icon URL.' });
  if (b.banner_url && !isValidSafeUrl(b.banner_url)) return res.status(400).json({ error: 'Invalid banner URL.' });

  const nextVisibility: 'public' | 'unlisted' | 'private' =
    b.visibility === 'public' || b.visibility === 'unlisted' || b.visibility === 'private'
      ? b.visibility
      : b.is_discoverable !== undefined
        ? b.is_discoverable
          ? 'public'
          : 'unlisted'
        : comm.visibility || (comm.is_discoverable ? 'public' : 'private');
  const nextDiscoverable = nextVisibility === 'public' ? 1 : 0;

  db.prepare(`
    UPDATE communities SET
      name = ?,
      description = ?,
      icon_url = ?,
      banner_url = ?,
      welcome_message = ?,
      rules = ?,
      is_discoverable = ?,
      visibility = ?,
      theme_color = ?
    WHERE id = ?
  `).run(
    typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, 50) : comm.name,
    typeof b.description === 'string' ? b.description.trim().slice(0, 300) : comm.description,
    typeof b.icon_url === 'string' ? b.icon_url.trim() : comm.icon_url,
    typeof b.banner_url === 'string' ? b.banner_url.trim() : comm.banner_url,
    typeof b.welcome_message === 'string' ? b.welcome_message.trim().slice(0, 300) : comm.welcome_message,
    typeof b.rules === 'string' ? b.rules.trim().slice(0, 1000) : comm.rules,
    nextDiscoverable,
    nextVisibility,
    typeof b.theme_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.theme_color) ? b.theme_color : comm.theme_color || '#3B82F6',
    cid
  );

  const updated = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(cid);
  const prevVis = comm.visibility || (comm.is_discoverable ? 'public' : 'private');
  if (prevVis === 'public' && nextVisibility !== 'public') {
    logCommunityAudit({
      communityId: cid,
      actorId: me.id,
      action: 'discovery_removed',
      reason: `Changed server visibility from public to ${nextVisibility}`,
      metadata: { from: prevVis, to: nextVisibility },
    });
  } else if (prevVis !== nextVisibility) {
    logCommunityAudit({
      communityId: cid,
      actorId: me.id,
      action: 'visibility_updated',
      reason: `Changed server visibility to ${nextVisibility}`,
      metadata: { from: prevVis, to: nextVisibility },
    });
  } else {
    logCommunityAudit({
      communityId: cid,
      actorId: me.id,
      action: 'community_updated',
      reason: 'Updated server profile and details',
    });
  }
  res.json({ community: hydrateCommunity(updated, me.id) });
});

router.post('/communities/:id/categories', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_channels && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to create categories.' });
  }
  const { name } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Category name required.' });
  const maxPos = (db.prepare(`SELECT COALESCE(MAX(position), -1) as p FROM community_categories WHERE community_id = ?`).get(cid) as { p: number }).p;
  const info = db.prepare(`INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)`).run(cid, name.trim().slice(0, 40), maxPos + 1);
  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    action: 'category_created',
    reason: `Created category "${name.trim().slice(0, 40)}"`,
  });
  res.status(201).json({ category: db.prepare(`SELECT * FROM community_categories WHERE id = ?`).get(info.lastInsertRowid) });
});

router.patch('/communities/:id/categories/:catId', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const catId = Number(req.params.catId);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_channels && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to rename categories.' });
  }
  const existing = db.prepare(`SELECT * FROM community_categories WHERE id = ? AND community_id = ?`).get(catId, cid) as any;
  if (!existing) return res.status(404).json({ error: 'Category not found.' });
  const { name } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Category name required.' });
  const cleanName = name.trim().slice(0, 40);
  db.prepare(`UPDATE community_categories SET name = ? WHERE id = ?`).run(cleanName, catId);
  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    action: 'category_updated',
    reason: `Renamed category "${existing.name}" to "${cleanName}"`,
  });
  res.json({ category: db.prepare(`SELECT * FROM community_categories WHERE id = ?`).get(catId) });
});

router.post('/communities/:id/channels', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_channels && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to create channels.' });
  }
  const { name, topic, type, categoryId } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Channel name required.' });
  const chType = ['text', 'voice', 'announcement'].includes(type) ? type : 'text';
  const cleanName = chType === 'voice' ? name.trim().slice(0, 40) : name.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').slice(0, 40);
  const maxPos = (db.prepare(`SELECT COALESCE(MAX(position), -1) as p FROM channels WHERE community_id = ?`).get(cid) as { p: number }).p;

  const info = db.prepare(`
    INSERT INTO channels (community_id, category_id, name, topic, type, position)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(cid, categoryId ? Number(categoryId) : null, cleanName, typeof topic === 'string' ? topic.trim().slice(0, 140) : '', chType, maxPos + 1);

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    action: 'channel_created',
    reason: `Created ${chType} channel #${cleanName}`,
  });
  res.status(201).json({ channel: db.prepare(`SELECT * FROM channels WHERE id = ?`).get(info.lastInsertRowid) });
});

router.patch('/channels/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const channelId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM channels WHERE id = ?`).get(channelId) as any;
  if (!existing) return res.status(404).json({ error: 'Channel not found.' });

  const cid = existing.community_id;
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  const isStaff = hasModPermission(req.authUser!, 'can_manage_communities');
  const body = req.body || {};
  const onlySlowmode =
    body.slowmode_seconds !== undefined &&
    body.name === undefined &&
    body.topic === undefined &&
    body.categoryId === undefined;

  if (onlySlowmode) {
    if (!perms?.manage_channels && !perms?.manage_messages && !isStaff) {
      return res.status(403).json({ error: 'Insufficient permissions to change channel slowmode.' });
    }
  } else if (!perms?.manage_channels && !isStaff) {
    return res.status(403).json({ error: 'Insufficient permissions to update channels.' });
  }

  let nextName = existing.name;
  if (typeof body.name === 'string' && body.name.trim()) {
    nextName =
      existing.type === 'voice'
        ? body.name.trim().slice(0, 40)
        : body.name.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || existing.name;
  }
  const nextTopic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 140) : existing.topic;
  let nextCategoryId = existing.category_id;
  if (body.categoryId !== undefined) {
    if (body.categoryId === null) {
      nextCategoryId = null;
    } else {
      const cat = db.prepare(`SELECT id FROM community_categories WHERE id = ? AND community_id = ?`).get(Number(body.categoryId), cid) as
        | { id: number }
        | undefined;
      if (!cat) return res.status(400).json({ error: 'Target category does not belong to this community.' });
      nextCategoryId = cat.id;
    }
  }
  const nextSlowmode =
    body.slowmode_seconds !== undefined
      ? Math.max(0, Math.min(21600, Math.round(Number(body.slowmode_seconds) || 0)))
      : existing.slowmode_seconds || 0;

  db.prepare(`
    UPDATE channels SET name = ?, topic = ?, category_id = ?, slowmode_seconds = ?
    WHERE id = ?
  `).run(nextName, nextTopic, nextCategoryId, nextSlowmode, channelId);

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    action: onlySlowmode ? 'channel_slowmode' : 'channel_updated',
    reason: onlySlowmode
      ? `Set #${nextName} slowmode to ${nextSlowmode}s`
      : `Updated channel #${nextName}`,
    metadata: { channelId, oldName: existing.name, newName: nextName, slowmode_seconds: nextSlowmode },
  });

  res.json({ channel: db.prepare(`SELECT * FROM channels WHERE id = ?`).get(channelId) });
});

router.patch('/communities/:id/reorder', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_channels && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to reorder channels or categories.' });
  }
  const comm = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(cid);
  if (!comm) return res.status(404).json({ error: 'Community not found.' });

  const { categoryIds, channelOrders } = req.body || {};
  db.transaction(() => {
    if (Array.isArray(categoryIds)) {
      const stmt = db.prepare(`UPDATE community_categories SET position = ? WHERE id = ? AND community_id = ?`);
      categoryIds.forEach((catId: any, idx: number) => {
        stmt.run(idx, Number(catId), cid);
      });
    }
    if (Array.isArray(channelOrders)) {
      const stmtWithCat = db.prepare(`UPDATE channels SET position = ?, category_id = ? WHERE id = ? AND community_id = ?`);
      const stmtPosOnly = db.prepare(`UPDATE channels SET position = ? WHERE id = ? AND community_id = ?`);
      for (const item of channelOrders) {
        if (!item || !Number.isFinite(Number(item.id))) continue;
        const pos = Math.max(0, Number(item.position) || 0);
        if (item.category_id !== undefined) {
          stmtWithCat.run(pos, item.category_id === null ? null : Number(item.category_id), Number(item.id), cid);
        } else {
          stmtPosOnly.run(pos, Number(item.id), cid);
        }
      }
    }
  })();

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    action: 'channels_reordered',
    reason: 'Reordered community categories or channels',
  });

  const updated = db.prepare(`SELECT * FROM communities WHERE id = ?`).get(cid);
  res.json({ community: hydrateCommunity(updated, req.authUser!.id) });
});

router.delete('/communities/:cid/channels/:channelId', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.cid);
  const channelId = Number(req.params.channelId);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_channels && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to delete channels.' });
  }
  const existing = db.prepare(`SELECT name FROM channels WHERE id = ? AND community_id = ?`).get(channelId, cid) as
    | { name: string }
    | undefined;
  db.prepare(`DELETE FROM channels WHERE id = ? AND community_id = ?`).run(channelId, cid);
  if (existing) {
    logCommunityAudit({
      communityId: cid,
      actorId: req.authUser!.id,
      action: 'channel_deleted',
      reason: `Deleted channel #${existing.name}`,
    });
  }
  res.json({ ok: true });
});

router.get('/communities/:id/members', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const online = realtimeHub.getOnlineUserIds();
  const isMember = db.prepare(`SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?`).get(cid, req.authUser!.id);
  if (!isMember && req.authUser!.role !== 'owner' && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'You must be a member to view community members.' });
  }

  const rows = db.prepare(`SELECT * FROM community_members WHERE community_id = ?`).all(cid) as any[];
  const roles = (db.prepare(`SELECT * FROM community_roles WHERE community_id = ? ORDER BY position DESC`).all(cid) as any[]).map((r) => ({
    ...r,
    permissions: JSON.parse(r.permissions_json || '{}'),
  }));
  const roleById = new Map(roles.map((r) => [r.id, r]));

  const members = rows.map((m) => {
    const u = hydratePublicUser(m.user_id, online);
    if (!u) return null;
    const assignedIds = (db.prepare(`SELECT role_id FROM community_member_roles WHERE community_id = ? AND user_id = ?`).all(cid, m.user_id) as { role_id: number }[]).map((x) => x.role_id);
    const sortedRoles = assignedIds.map((id) => roleById.get(id)).filter(Boolean).sort((a, b) => b.position - a.position);
    return {
      ...m,
      user: u,
      role_ids: assignedIds,
      top_role: sortedRoles[0] || null,
    };
  }).filter(Boolean);

  res.json({ members, roles });
});

router.post('/communities/:id/roles', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_roles && !perms?.isOwner) {
    return res.status(403).json({ error: 'Only the community owner or role managers can create roles.' });
  }
  const { name, color, position, permissions } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Role name required.' });
  const cleanColor = typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3B82F6';
  const info = db.prepare(`
    INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
    VALUES (?, ?, ?, ?, ?, 0)
  `).run(cid, name.trim().slice(0, 32), cleanColor, Number(position) || 5, JSON.stringify(permissions || {}));
  const role = db.prepare(`SELECT * FROM community_roles WHERE id = ?`).get(info.lastInsertRowid) as any;
  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    action: 'role_created',
    reason: `Created role "${role.name}"`,
  });
  res.status(201).json({ role: { ...role, permissions: JSON.parse(role.permissions_json) } });
});

router.post('/communities/:cid/members/:uid/roles', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.cid);
  const targetUid = Number(req.params.uid);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.manage_roles && !perms?.isOwner) {
    return res.status(403).json({ error: 'Insufficient permissions to assign roles.' });
  }
  const { roleIds } = req.body || {};
  if (!Array.isArray(roleIds)) return res.status(400).json({ error: 'roleIds array required.' });
  db.transaction(() => {
    db.prepare(`DELETE FROM community_member_roles WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
    const ins = db.prepare(`INSERT OR IGNORE INTO community_member_roles (community_id, user_id, role_id) VALUES (?, ?, ?)`);
    for (const rid of roleIds) ins.run(cid, targetUid, Number(rid));
  })();
  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: 'member_roles_updated',
    reason: `Updated member roles (${roleIds.length} assigned)`,
  });
  res.json({ ok: true });
});

router.post('/communities/:cid/members/:uid/kick', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.cid);
  const targetUid = Number(req.params.uid);
  const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(cid) as { owner_id: number | null } | undefined;
  if (!comm) return res.status(404).json({ error: 'Community not found.' });
  if (comm.owner_id === targetUid) return res.status(400).json({ error: 'Cannot kick the community owner.' });
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.kick_members && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to remove members.' });
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : 'Removed by server staff';
  db.prepare(`DELETE FROM community_member_roles WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
  db.prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: 'member_kicked',
    reason,
  });
  res.json({ ok: true });
});

router.get('/communities/:id/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  const isStaff =
    hasModPermission(req.authUser!, 'can_manage_communities') ||
    hasModPermission(req.authUser!, 'can_view_moderation_logs');
  const canView =
    Boolean(perms?.isOwner || perms?.manage_channels || perms?.manage_roles || perms?.kick_members || perms?.manage_messages) ||
    isStaff;
  if (!canView) {
    return res.status(403).json({ error: 'You do not have permission to view this community audit log.' });
  }

  const logs = db.prepare(`
    SELECT al.*,
           au.username as actor_username, ap.display_name as actor_display_name,
           tu.username as target_username, tp.display_name as target_display_name
    FROM community_audit_logs al
    LEFT JOIN users au ON au.id = al.actor_id
    LEFT JOIN profiles ap ON ap.user_id = al.actor_id
    LEFT JOIN users tu ON tu.id = al.target_user_id
    LEFT JOIN profiles tp ON tp.user_id = al.target_user_id
    WHERE al.community_id = ?
    ORDER BY al.id DESC
    LIMIT 80
  `).all(cid);

  res.json({ logs });
});

function assertCanModerateCommunityMember(cid: number, actor: AuthenticatedRequest['authUser'], targetUid: number):
  | { ok: false; errorStatus: number; error: string }
  | { ok: true; comm: { id: number; name: string; owner_id: number | null }; targetUser: { id: number; role: string; username: string }; perms: ReturnType<typeof getMemberPerms> } {
  const comm = db.prepare(`SELECT id, name, owner_id FROM communities WHERE id = ?`).get(cid) as
    | { id: number; name: string; owner_id: number | null }
    | undefined;
  if (!comm) return { ok: false, errorStatus: 404, error: 'Community not found.' };
  if (comm.owner_id === targetUid) return { ok: false, errorStatus: 400, error: 'Cannot take moderation action against the community owner.' };
  const targetUser = db.prepare(`SELECT id, role, username FROM users WHERE id = ?`).get(targetUid) as
    | { id: number; role: string; username: string }
    | undefined;
  if (!targetUser) return { ok: false, errorStatus: 404, error: 'Target user not found.' };
  if (targetUser.role === 'owner' && actor!.role !== 'owner') {
    return { ok: false, errorStatus: 403, error: 'Cannot moderate the Platform Owner.' };
  }
  const perms = getMemberPerms(cid, actor!.id, actor!.role);
  const allowed = Boolean(
    perms?.isOwner || perms?.kick_members || hasModPermission(actor!, 'can_manage_communities')
  );
  if (!allowed) {
    return { ok: false, errorStatus: 403, error: 'Insufficient permissions for community moderation.' };
  }
  return { ok: true, comm, targetUser, perms };
}

router.post('/communities/:id/kick', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const { userId, reason } = req.body || {};
  const targetUid = Number(userId);
  const check = assertCanModerateCommunityMember(cid, req.authUser!, targetUid);
  if (!check.ok) return res.status(check.errorStatus).json({ error: check.error });

  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 240) : 'Removed by server staff';
  db.prepare(`DELETE FROM community_member_roles WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
  db.prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
  db.prepare(`
    INSERT INTO notifications (user_id, type, title, body)
    VALUES (?, 'moderation', ?, ?)
  `).run(targetUid, `Removed from ${check.comm.name}`, `Reason: ${cleanReason}`);
  realtimeHub.sendToUser(targetUid, 'notification:new', { type: 'moderation', communityId: cid });
  realtimeHub.sendToUser(targetUid, 'community:updated', { communityId: cid, action: 'kicked' });

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: 'member_kicked',
    reason: cleanReason,
  });
  res.json({ ok: true });
});

router.post('/communities/:id/ban', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const { userId, reason, deleteMessagesDays } = req.body || {};
  const targetUid = Number(userId);
  const check = assertCanModerateCommunityMember(cid, req.authUser!, targetUid);
  if (!check.ok) return res.status(check.errorStatus).json({ error: check.error });

  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 240) : 'Banned from community';
  const days = Math.max(0, Math.min(30, Number(deleteMessagesDays) || 0));

  db.transaction(() => {
    db.prepare(`
      INSERT INTO community_bans (community_id, user_id, moderator_id, reason)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(community_id, user_id) DO UPDATE SET moderator_id = excluded.moderator_id, reason = excluded.reason, created_at = datetime('now')
    `).run(cid, targetUid, req.authUser!.id, cleanReason);
    db.prepare(`DELETE FROM community_member_roles WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
    db.prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
    if (days > 0) {
      const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
      db.prepare(`
        UPDATE messages SET deleted_at = datetime('now')
        WHERE author_id = ? AND deleted_at IS NULL AND created_at >= ?
          AND channel_id IN (SELECT id FROM channels WHERE community_id = ?)
      `).run(targetUid, cutoff, cid);
    }
  })();

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, body)
    VALUES (?, 'moderation', ?, ?)
  `).run(targetUid, `Banned from ${check.comm.name}`, `Reason: ${cleanReason}`);
  realtimeHub.sendToUser(targetUid, 'notification:new', { type: 'moderation', communityId: cid });
  realtimeHub.sendToUser(targetUid, 'community:updated', { communityId: cid, action: 'banned' });

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: 'member_banned',
    reason: cleanReason,
    metadata: { deleteMessagesDays: days },
  });
  res.json({ ok: true });
});

router.get('/communities/:id/bans', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.isOwner && !perms?.kick_members && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to view community bans.' });
  }
  const bans = db.prepare(`
    SELECT cb.*, u.username, p.display_name, mu.username as moderator_username
    FROM community_bans cb
    JOIN users u ON u.id = cb.user_id
    LEFT JOIN profiles p ON p.user_id = cb.user_id
    LEFT JOIN users mu ON mu.id = cb.moderator_id
    WHERE cb.community_id = ?
    ORDER BY cb.id DESC
  `).all(cid);
  res.json({ bans });
});

router.delete('/communities/:id/bans/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const targetUid = Number(req.params.userId);
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.isOwner && !perms?.kick_members && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to unban members.' });
  }
  const resDel = db.prepare(`DELETE FROM community_bans WHERE community_id = ? AND user_id = ?`).run(cid, targetUid);
  if (resDel.changes === 0) return res.status(404).json({ error: 'User is not banned from this community.' });
  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: 'member_unbanned',
    reason: 'Community ban lifted',
  });
  res.json({ ok: true });
});

router.post('/communities/:id/timeout', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const { userId, minutes, reason } = req.body || {};
  const targetUid = Number(userId);
  const comm = db.prepare(`SELECT id, name, owner_id FROM communities WHERE id = ?`).get(cid) as
    | { id: number; name: string; owner_id: number | null }
    | undefined;
  if (!comm) return res.status(404).json({ error: 'Community not found.' });
  if (comm.owner_id === targetUid) return res.status(400).json({ error: 'Cannot timeout the community owner.' });
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.isOwner && !perms?.kick_members && !perms?.manage_messages && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to timeout members.' });
  }
  const mins = Math.max(0, Math.min(40320, Math.round(Number(minutes) || 0)));
  const mutedUntil = mins > 0 ? new Date(Date.now() + mins * 60_000).toISOString() : null;
  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 240) : mins > 0 ? `Timed out for ${mins} minutes` : 'Timeout cleared';

  const upd = db.prepare(`UPDATE community_members SET muted_until = ? WHERE community_id = ? AND user_id = ?`).run(mutedUntil, cid, targetUid);
  if (upd.changes === 0) return res.status(404).json({ error: 'User is not a member of this community.' });

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, body)
    VALUES (?, 'moderation', ?, ?)
  `).run(
    targetUid,
    mins > 0 ? `Timed out in ${comm.name} (${mins}m)` : `Timeout lifted in ${comm.name}`,
    cleanReason
  );
  realtimeHub.sendToUser(targetUid, 'notification:new', { type: 'moderation', communityId: cid });

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: mins > 0 ? 'member_timed_out' : 'member_timeout_cleared',
    reason: cleanReason,
    metadata: { minutes: mins, muted_until: mutedUntil },
  });
  res.json({ ok: true, muted_until: mutedUntil });
});

router.post('/communities/:id/warn', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const { userId, reason } = req.body || {};
  const targetUid = Number(userId);
  const comm = db.prepare(`SELECT id, name, owner_id FROM communities WHERE id = ?`).get(cid) as
    | { id: number; name: string; owner_id: number | null }
    | undefined;
  if (!comm) return res.status(404).json({ error: 'Community not found.' });
  const perms = getMemberPerms(cid, req.authUser!.id, req.authUser!.role);
  if (!perms?.isOwner && !perms?.kick_members && !perms?.manage_messages && !hasModPermission(req.authUser!, 'can_manage_communities')) {
    return res.status(403).json({ error: 'Insufficient permissions to warn members.' });
  }
  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 240) : '';
  if (!cleanReason) return res.status(400).json({ error: 'Warning reason is required.' });

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, body)
    VALUES (?, 'warning', ?, ?)
  `).run(targetUid, `Warning in ${comm.name}`, cleanReason);
  realtimeHub.sendToUser(targetUid, 'notification:new', { type: 'warning', communityId: cid });

  logCommunityAudit({
    communityId: cid,
    actorId: req.authUser!.id,
    targetUserId: targetUid,
    action: 'member_warned',
    reason: cleanReason,
  });
  res.json({ ok: true });
});

router.post('/channels/:id/purge', requireAuth, (req: AuthenticatedRequest, res) => {
  const channelId = Number(req.params.id);
  const ch = db.prepare(`SELECT id, community_id, name FROM channels WHERE id = ?`).get(channelId) as
    | { id: number; community_id: number; name: string }
    | undefined;
  if (!ch) return res.status(404).json({ error: 'Channel not found.' });

  const perms = getMemberPerms(ch.community_id, req.authUser!.id, req.authUser!.role);
  const allowed = Boolean(
    perms?.isOwner ||
      perms?.manage_messages ||
      hasModPermission(req.authUser!, 'can_manage_communities') ||
      hasModPermission(req.authUser!, 'can_delete_messages')
  );
  if (!allowed) {
    return res.status(403).json({ error: 'Insufficient permissions to purge channel messages.' });
  }

  const count = Math.max(1, Math.min(100, Math.round(Number(req.body?.count) || 10)));
  const rows = db
    .prepare(`SELECT id FROM messages WHERE channel_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?`)
    .all(channelId, count) as { id: number }[];
  const ids = rows.map((r) => r.id);

  if (ids.length > 0) {
    const upd = db.prepare(`UPDATE messages SET deleted_at = datetime('now') WHERE id = ?`);
    db.transaction(() => {
      for (const id of ids) upd.run(id);
    })();
    const room = `channel:${channelId}`;
    for (const id of ids) {
      realtimeHub.broadcastRoom(room, 'message:deleted', { room, messageId: id });
    }
    logCommunityAudit({
      communityId: ch.community_id,
      actorId: req.authUser!.id,
      action: 'messages_purged',
      reason: `Purged ${ids.length} message(s) in #${ch.name}`,
      metadata: { channelId, count: ids.length },
    });
  }

  res.json({ ok: true, purgedCount: ids.length, purgedIds: ids });
});

export default router;
