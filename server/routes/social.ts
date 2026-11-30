import { Router } from 'express';
import { db } from '../db.ts';
import {
  AuthenticatedRequest,
  hydratePublicUser,
  requireActiveAccount,
  requireAuth,
} from '../auth.ts';
import { realtimeHub } from '../ws.ts';

const router = Router();

function areFriends(a: number, b: number): boolean {
  const [uA, uB] = a < b ? [a, b] : [b, a];
  return Boolean(db.prepare(`SELECT 1 FROM friends WHERE user_a = ? AND user_b = ?`).get(uA, uB));
}

function isBlockedEitherWay(a: number, b: number): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`).get(a, b, b, a));
}

function haveMutualCommunityOrFriend(a: number, b: number): boolean {
  const mutualComm = db.prepare(`
    SELECT 1 FROM community_members cm1
    JOIN community_members cm2 ON cm1.community_id = cm2.community_id
    WHERE cm1.user_id = ? AND cm2.user_id = ? LIMIT 1
  `).get(a, b);
  return Boolean(mutualComm);
}

router.get('/users/search', requireAuth, (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const online = realtimeHub.getOnlineUserIds();
  const rows = db.prepare(`
    SELECT u.id FROM users u
    JOIN profiles p ON p.user_id = u.id
    WHERE u.id != ? AND (u.username LIKE ? OR p.display_name LIKE ?)
    ORDER BY u.last_active_at DESC
    LIMIT 25
  `).all(req.authUser!.id, `%${q}%`, `%${q}%`) as { id: number }[];

  const users = rows.map((r) => hydratePublicUser(r.id, online)).filter(Boolean);
  res.json({ users });
});

router.get('/users/:id/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const viewer = req.authUser!;
  const targetId = Number(req.params.id);
  if (!Number.isFinite(targetId)) return res.status(400).json({ error: 'Invalid user ID.' });
  const online = realtimeHub.getOnlineUserIds();
  const user = hydratePublicUser(targetId, online);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const isSelf = viewer.id === targetId;
  const isStaffViewer = viewer.role === 'owner' || (viewer.role === 'moderator' && viewer.permissions?.is_disabled !== 1);
  const isFriend = !isSelf && areFriends(viewer.id, targetId);
  const isBlocked = !isSelf && Boolean(db.prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).get(viewer.id, targetId));
  const blockedEither = !isSelf && isBlockedEitherWay(viewer.id, targetId);
  const mutualCommunities = isSelf
    ? []
    : (db.prepare(`
        SELECT c.id, c.name, c.icon_url FROM communities c
        JOIN community_members cm1 ON cm1.community_id = c.id AND cm1.user_id = ?
        JOIN community_members cm2 ON cm2.community_id = c.id AND cm2.user_id = ?
      `).all(viewer.id, targetId) as { id: number; name: string; icon_url: string }[]);
  const hasMutual = mutualCommunities.length > 0;

  const profileViewPolicy = (user.profile.privacy_profile_view || 'everyone') as 'everyone' | 'mutuals' | 'friends' | 'nobody';
  const profileCardVisibility = (user.profile.profile_card_visibility || 'full') as 'full' | 'minimal';

  let canViewFull = true;
  let restrictionReason: string | undefined;

  if (!isSelf && !isStaffViewer) {
    if (blockedEither) {
      canViewFull = false;
      restrictionReason = isBlocked
        ? 'Full profile is hidden because you have blocked this account.'
        : 'Full profile is unavailable due to block settings.';
    } else if (profileViewPolicy === 'nobody') {
      canViewFull = false;
      restrictionReason = 'This user limits their profile to a minimal public card.';
    } else if (profileViewPolicy === 'friends' && !isFriend) {
      canViewFull = false;
      restrictionReason = 'Only friends can view this user’s full profile.';
    } else if (profileViewPolicy === 'mutuals' && !isFriend && !hasMutual) {
      canViewFull = false;
      restrictionReason = 'Only friends and shared community members can view this user’s full profile.';
    }
  }

  let returnedUser = user;
  let returnedMutuals = mutualCommunities;

  if (!canViewFull) {
    returnedUser = {
      ...user,
      profile_restricted: true,
      restriction_reason: restrictionReason,
      badges: [],
      profile: {
        ...user.profile,
        bio: '',
        custom_status: '',
        banner_url: '',
        accent_color: '#3B82F6',
        profile_theme: 'obsidian',
        profile_decoration: 'none',
        profile_effect: 'none',
        show_timezone: 0,
        theme_config: {},
      },
    };
    returnedMutuals = [];
  } else if (!isSelf && profileCardVisibility === 'minimal') {
    returnedUser = {
      ...user,
      profile: {
        ...user.profile,
        banner_url: '',
        accent_color: '#3B82F6',
        profile_theme: 'obsidian',
        profile_decoration: 'none',
        profile_effect: 'none',
        theme_config: {},
      },
    };
  }

  const dmPolicy = user.profile.privacy_dm || 'everyone';
  const friendReqPolicy = user.profile.privacy_friend_req || 'everyone';

  const canDm =
    !isSelf &&
    !blockedEither &&
    dmPolicy !== 'nobody' &&
    (dmPolicy !== 'friends' || isFriend);
  const dmReason = isSelf
    ? undefined
    : blockedEither
    ? 'Messaging is unavailable due to block settings.'
    : dmPolicy === 'nobody'
    ? 'This user has disabled direct messages.'
    : dmPolicy === 'friends' && !isFriend
    ? 'Only friends can message this user.'
    : undefined;

  const canFriendRequest =
    !isSelf &&
    !isFriend &&
    !blockedEither &&
    friendReqPolicy !== 'nobody' &&
    (friendReqPolicy !== 'mutuals' || hasMutual);
  const friendRequestReason = isSelf
    ? undefined
    : isFriend
    ? 'Already friends.'
    : blockedEither
    ? 'Cannot send friend request due to block settings.'
    : friendReqPolicy === 'nobody'
    ? 'This user is not accepting friend requests.'
    : friendReqPolicy === 'mutuals' && !hasMutual
    ? 'Only shared community members can send friend requests.'
    : undefined;

  let friendRequestStatus: 'none' | 'incoming' | 'outgoing' | 'friends' = isFriend ? 'friends' : 'none';
  let friendRequestId: number | null = null;
  if (!isSelf && !isFriend) {
    const incoming = db
      .prepare(`SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'`)
      .get(targetId, viewer.id) as { id: number } | undefined;
    if (incoming) {
      friendRequestStatus = 'incoming';
      friendRequestId = incoming.id;
    } else {
      const outgoing = db
        .prepare(`SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'`)
        .get(viewer.id, targetId) as { id: number } | undefined;
      if (outgoing) {
        friendRequestStatus = 'outgoing';
        friendRequestId = outgoing.id;
      }
    }
  }

  res.json({
    user: returnedUser,
    isFriend,
    isBlocked,
    mutualCommunities: returnedMutuals,
    viewerAccess: {
      iBlockedThem: isBlocked,
      canDm,
      dmReason,
      canFriendRequest,
      friendRequestReason,
      friendRequestStatus,
      friendRequestId,
      dmPolicy,
      friendReqPolicy,
      profileViewPolicy,
      profileCardVisibility,
    },
  });
});

router.get('/friends', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const online = realtimeHub.getOnlineUserIds();

  const friendRows = db.prepare(`
    SELECT CASE WHEN user_a = ? THEN user_b ELSE user_a END as friend_id, created_at
    FROM friends
    WHERE user_a = ? OR user_b = ?
  `).all(me, me, me) as { friend_id: number; created_at: string }[];

  const friends = friendRows.map((r) => hydratePublicUser(r.friend_id, online)).filter(Boolean);

  const reqRows = db.prepare(`
    SELECT * FROM friend_requests
    WHERE (sender_id = ? OR receiver_id = ?) AND status = 'pending'
    ORDER BY created_at DESC
  `).all(me, me) as any[];

  const requests = reqRows.map((r) => {
    const otherId = r.sender_id === me ? r.receiver_id : r.sender_id;
    return {
      ...r,
      direction: r.sender_id === me ? 'outgoing' : 'incoming',
      other_user: hydratePublicUser(otherId, online),
    };
  }).filter((r) => r.other_user);

  const blockedRows = db.prepare(`SELECT blocked_id FROM blocks WHERE blocker_id = ?`).all(me) as { blocked_id: number }[];
  const blocked = blockedRows.map((r) => hydratePublicUser(r.blocked_id, online)).filter(Boolean);

  res.json({ friends, requests, blocked });
});

router.post('/friends/request', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const { username, userId } = req.body || {};
  let targetId = Number(userId);
  if (!Number.isFinite(targetId) && typeof username === 'string' && username.trim()) {
    const row = db.prepare(`SELECT id FROM users WHERE username = ?`).get(username.trim()) as { id: number } | undefined;
    if (row) targetId = row.id;
  }
  if (!Number.isFinite(targetId)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (targetId === me) {
    return res.status(400).json({ error: 'You cannot add yourself as a friend.' });
  }
  if (isBlockedEitherWay(me, targetId)) {
    return res.status(403).json({ error: 'Cannot send friend request due to block settings.' });
  }
  if (areFriends(me, targetId)) {
    return res.status(409).json({ error: 'You are already friends.' });
  }

  const targetProfile = db.prepare(`SELECT privacy_friend_req FROM profiles WHERE user_id = ?`).get(targetId) as { privacy_friend_req: string } | undefined;
  if (!targetProfile) return res.status(404).json({ error: 'User not found.' });
  if (targetProfile.privacy_friend_req === 'nobody') {
    return res.status(403).json({ error: 'This user is not accepting friend requests.' });
  }
  if (targetProfile.privacy_friend_req === 'mutuals' && !haveMutualCommunityOrFriend(me, targetId)) {
    return res.status(403).json({ error: 'This user only accepts friend requests from shared community members.' });
  }

  // Check if reverse pending request exists — auto-accept!
  const reverse = db.prepare(`
    SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'
  `).get(targetId, me) as { id: number } | undefined;

  if (reverse) {
    const [uA, uB] = me < targetId ? [me, targetId] : [targetId, me];
    db.prepare(`UPDATE friend_requests SET status = 'accepted' WHERE id = ?`).run(reverse.id);
    db.prepare(`INSERT OR IGNORE INTO friends (user_a, user_b) VALUES (?, ?)`).run(uA, uB);
    realtimeHub.sendToUser(targetId, 'friend:updated', { user_id: me });
    return res.json({ status: 'accepted' });
  }

  const existing = db.prepare(`SELECT id, status FROM friend_requests WHERE sender_id = ? AND receiver_id = ?`).get(me, targetId) as
    | { id: number; status: string }
    | undefined;
  if (existing && existing.status === 'pending') {
    return res.status(409).json({ error: 'Friend request already sent.' });
  }
  if (existing) {
    db.prepare(`UPDATE friend_requests SET status = 'pending', created_at = datetime('now') WHERE id = ?`).run(existing.id);
  } else {
    db.prepare(`INSERT INTO friend_requests (sender_id, receiver_id, status) VALUES (?, ?, 'pending')`).run(me, targetId);
  }

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, link_target)
    VALUES (?, 'friend_request', 'New Friend Request', ?, 'friends')
  `).run(targetId, `${req.authUser!.profile.display_name} (@${req.authUser!.username}) sent you a friend request.`);

  realtimeHub.sendToUser(targetId, 'notification:new', { type: 'friend_request' });
  realtimeHub.sendToUser(targetId, 'friend:updated', { user_id: me });
  res.status(201).json({ status: 'pending' });
});

router.post('/friends/requests/:id/respond', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const reqId = Number(req.params.id);
  const { action } = req.body || {};
  if (!['accept', 'decline'].includes(action)) {
    return res.status(400).json({ error: 'Action must be accept or decline.' });
  }
  const row = db.prepare(`SELECT * FROM friend_requests WHERE id = ? AND receiver_id = ? AND status = 'pending'`).get(reqId, req.authUser!.id) as any;
  if (!row) return res.status(404).json({ error: 'Friend request not found.' });

  if (action === 'accept') {
    const [uA, uB] = row.sender_id < row.receiver_id ? [row.sender_id, row.receiver_id] : [row.receiver_id, row.sender_id];
    db.transaction(() => {
      db.prepare(`UPDATE friend_requests SET status = 'accepted' WHERE id = ?`).run(reqId);
      db.prepare(`INSERT OR IGNORE INTO friends (user_a, user_b) VALUES (?, ?)`).run(uA, uB);
      db.prepare(`
        INSERT INTO notifications (user_id, type, title, body, link_target)
        VALUES (?, 'friend_accepted', 'Friend Request Accepted', ?, 'friends')
      `).run(row.sender_id, `${req.authUser!.profile.display_name} accepted your friend request.`);
    })();
    realtimeHub.sendToUser(row.sender_id, 'notification:new', { type: 'friend_accepted' });
  } else {
    db.prepare(`UPDATE friend_requests SET status = 'declined' WHERE id = ?`).run(reqId);
  }

  realtimeHub.sendToUser(row.sender_id, 'friend:updated', { user_id: req.authUser!.id });
  res.json({ ok: true });
});

router.delete('/friends/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  const otherId = Number(req.params.userId);
  const me = req.authUser!.id;
  const [uA, uB] = me < otherId ? [me, otherId] : [otherId, me];
  db.prepare(`DELETE FROM friends WHERE user_a = ? AND user_b = ?`).run(uA, uB);
  realtimeHub.sendToUser(otherId, 'friend:updated', { user_id: me });
  res.json({ ok: true });
});

router.post('/users/:id/block', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  const me = req.authUser!.id;
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }
  if (targetId === me) return res.status(400).json({ error: 'Cannot block yourself.' });
  const targetExists = db.prepare(`SELECT id FROM users WHERE id = ?`).get(targetId);
  if (!targetExists) return res.status(404).json({ error: 'User not found.' });

  const [uA, uB] = me < targetId ? [me, targetId] : [targetId, me];
  db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)`).run(me, targetId);
    db.prepare(`DELETE FROM friends WHERE user_a = ? AND user_b = ?`).run(uA, uB);
    db.prepare(`DELETE FROM friend_requests WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)`).run(me, targetId, targetId, me);
  })();
  realtimeHub.sendToUser(me, 'friend:updated', { user_id: targetId });
  realtimeHub.sendToUser(targetId, 'friend:updated', { user_id: me });
  realtimeHub.sendToUser(me, 'conversation:updated', { user_id: targetId });
  realtimeHub.sendToUser(targetId, 'conversation:updated', { user_id: me });
  res.json({ ok: true, blocked: true });
});

router.delete('/users/:id/block', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  const me = req.authUser!.id;
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }
  db.prepare(`DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).run(me, targetId);
  realtimeHub.sendToUser(me, 'friend:updated', { user_id: targetId });
  realtimeHub.sendToUser(targetId, 'friend:updated', { user_id: me });
  realtimeHub.sendToUser(me, 'conversation:updated', { user_id: targetId });
  realtimeHub.sendToUser(targetId, 'conversation:updated', { user_id: me });
  res.json({ ok: true, blocked: false });
});

// Conversations (DMs & Group Chats)
router.get('/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const online = realtimeHub.getOnlineUserIds();

  const rows = db.prepare(`
    SELECT c.*, cp.last_read_message_id, cp.is_muted
    FROM conversations c
    JOIN conversation_participants cp ON cp.conversation_id = c.id
    WHERE cp.user_id = ?
    ORDER BY c.created_at DESC
  `).all(me) as any[];

  const conversations = rows.map((c) => {
    const partRows = db.prepare(
      `SELECT user_id, last_read_message_id FROM conversation_participants WHERE conversation_id = ?`
    ).all(c.id) as { user_id: number; last_read_message_id: number }[];
    const participants = partRows.map((p) => hydratePublicUser(p.user_id, online)).filter(Boolean);
    const read_states = partRows.map((p) => ({
      user_id: p.user_id,
      last_read_message_id: Number(p.last_read_message_id || 0),
    }));
    const unread = db.prepare(`
      SELECT COUNT(*) as cnt FROM messages
      WHERE conversation_id = ? AND id > ? AND author_id != ? AND deleted_at IS NULL
    `).get(c.id, c.last_read_message_id || 0, me) as { cnt: number };
    const lastMsg = db.prepare(`
      SELECT id, content, author_id, created_at, deleted_at FROM messages
      WHERE conversation_id = ? ORDER BY id DESC LIMIT 1
    `).get(c.id) as any;

    let dm_block_state: 'none' | 'blocked_by_me' | 'blocked_by_other' = 'none';
    if (c.type === 'dm') {
      const otherRow = partRows.find((p) => p.user_id !== me);
      if (otherRow) {
        if (db.prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).get(me, otherRow.user_id)) {
          dm_block_state = 'blocked_by_me';
        } else if (db.prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).get(otherRow.user_id, me)) {
          dm_block_state = 'blocked_by_other';
        }
      }
    }

    return {
      ...c,
      unread_count: unread.cnt,
      participants,
      read_states,
      last_message: lastMsg || null,
      dm_block_state,
    };
  });

  res.json({ conversations });
});

router.post('/conversations/dm', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const targetId = Number(req.body?.userId);
  if (!Number.isFinite(targetId) || targetId === me) {
    return res.status(400).json({ error: 'Valid target user required.' });
  }
  if (isBlockedEitherWay(me, targetId)) {
    return res.status(403).json({ error: 'Messaging is unavailable due to a user block.' });
  }

  const targetProfile = db.prepare(`SELECT privacy_dm FROM profiles WHERE user_id = ?`).get(targetId) as { privacy_dm: string } | undefined;
  if (!targetProfile) return res.status(404).json({ error: 'User not found.' });
  if (targetProfile.privacy_dm === 'nobody') {
    return res.status(403).json({ error: 'This user has disabled direct messages.' });
  }
  if (targetProfile.privacy_dm === 'friends' && !areFriends(me, targetId)) {
    return res.status(403).json({ error: 'This user only accepts direct messages from friends.' });
  }

  // Return existing DM if found
  const existing = db.prepare(`
    SELECT c.id FROM conversations c
    JOIN conversation_participants p1 ON p1.conversation_id = c.id AND p1.user_id = ?
    JOIN conversation_participants p2 ON p2.conversation_id = c.id AND p2.user_id = ?
    WHERE c.type = 'dm'
    LIMIT 1
  `).get(me, targetId) as { id: number } | undefined;

  if (existing) {
    return res.json({ conversationId: existing.id });
  }

  const convId = db.transaction(() => {
    const info = db.prepare(`INSERT INTO conversations (type, owner_id) VALUES ('dm', ?)`).run(me);
    const id = info.lastInsertRowid as number;
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(id, me);
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(id, targetId);
    return id;
  })();

  realtimeHub.sendToUser(targetId, 'conversation:updated', { conversationId: convId });
  res.status(201).json({ conversationId: convId });
});

router.post('/conversations/group', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const { name, memberIds } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Group chat name is required.' });
  }
  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    return res.status(400).json({ error: 'Select at least one participant.' });
  }
  const uniqueIds = Array.from(new Set([me, ...memberIds.map(Number).filter((n) => Number.isFinite(n))]));

  const convId = db.transaction(() => {
    const info = db.prepare(`INSERT INTO conversations (type, name, owner_id) VALUES ('group', ?, ?)`).run(name.trim().slice(0, 60), me);
    const id = info.lastInsertRowid as number;
    const stmt = db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`);
    for (const uid of uniqueIds) stmt.run(id, uid);
    return id;
  })();

  for (const uid of uniqueIds) {
    realtimeHub.sendToUser(uid, 'conversation:updated', { conversationId: convId });
  }
  res.status(201).json({ conversationId: convId });
});

router.patch('/conversations/:id/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const convId = Number(req.params.id);
  const { is_muted } = req.body || {};
  db.prepare(`UPDATE conversation_participants SET is_muted = ? WHERE conversation_id = ? AND user_id = ?`).run(
    is_muted ? 1 : 0, convId, req.authUser!.id
  );
  res.json({ ok: true });
});

router.post('/conversations/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const convId = Number(req.params.id);
  const latest = db.prepare(`SELECT COALESCE(MAX(id), 0) as maxId FROM messages WHERE conversation_id = ?`).get(convId) as { maxId: number };
  db.prepare(`
    UPDATE conversation_participants SET last_read_message_id = ?
    WHERE conversation_id = ? AND user_id = ?
  `).run(latest.maxId, convId, req.authUser!.id);

  realtimeHub.broadcastRoom(`conv:${convId}`, 'read:updated', {
    conversation_id: convId,
    user_id: req.authUser!.id,
    last_read_message_id: latest.maxId,
  });
  res.json({ ok: true, last_read_message_id: latest.maxId });
});

export default router;
