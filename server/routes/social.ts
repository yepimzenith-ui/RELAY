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
  const targetId = Number(req.params.id);
  if (!Number.isFinite(targetId)) return res.status(400).json({ error: 'Invalid user ID.' });
  const online = realtimeHub.getOnlineUserIds();
  const user = hydratePublicUser(targetId, online);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const isFriend = areFriends(req.authUser!.id, targetId);
  const isBlocked = Boolean(db.prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).get(req.authUser!.id, targetId));
  const mutualCommunities = db.prepare(`
    SELECT c.id, c.name, c.icon_url FROM communities c
    JOIN community_members cm1 ON cm1.community_id = c.id AND cm1.user_id = ?
    JOIN community_members cm2 ON cm2.community_id = c.id AND cm2.user_id = ?
  `).all(req.authUser!.id, targetId);

  res.json({ user, isFriend, isBlocked, mutualCommunities });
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
  if (targetId === me) return res.status(400).json({ error: 'Cannot block yourself.' });
  const [uA, uB] = me < targetId ? [me, targetId] : [targetId, me];
  db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)`).run(me, targetId);
    db.prepare(`DELETE FROM friends WHERE user_a = ? AND user_b = ?`).run(uA, uB);
    db.prepare(`DELETE FROM friend_requests WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)`).run(me, targetId, targetId, me);
  })();
  res.json({ ok: true });
});

router.delete('/users/:id/block', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  db.prepare(`DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).run(req.authUser!.id, targetId);
  res.json({ ok: true });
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

    return {
      ...c,
      unread_count: unread.cnt,
      participants,
      read_states,
      last_message: lastMsg || null,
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
