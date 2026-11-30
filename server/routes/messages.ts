import { Router } from 'express';
import { db } from '../db.ts';
import {
  AuthenticatedRequest,
  checkRateLimit,
  hasModPermission,
  hydratePublicUser,
  isValidSafeUrl,
  logModAction,
  requireAuth,
  requireNotTimedOut,
} from '../auth.ts';
import { realtimeHub } from '../ws.ts';
import type { CustomAsset, Message } from '../../src/types.ts';

const router = Router();

function canAccessChannel(userId: number, channelId: number): { ok: boolean; communityId?: number } {
  const row = db.prepare(`
    SELECT c.community_id FROM channels c
    JOIN community_members cm ON cm.community_id = c.community_id
    LEFT JOIN community_bans cb ON cb.community_id = c.community_id AND cb.user_id = cm.user_id
    WHERE c.id = ? AND cm.user_id = ? AND cb.id IS NULL
  `).get(channelId, userId) as { community_id: number } | undefined;
  return row ? { ok: true, communityId: row.community_id } : { ok: false };
}

function canAccessConversation(userId: number, convId: number): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`).get(convId, userId));
}

export function hydrateMessage(row: any): Message {
  const online = realtimeHub.getOnlineUserIds();
  const author = hydratePublicUser(row.author_id, online)!;
  let reply_preview = null;
  if (row.reply_to_id) {
    const parent = db.prepare(`
      SELECT m.id, m.content, p.display_name, u.username
      FROM messages m
      JOIN users u ON u.id = m.author_id
      JOIN profiles p ON p.user_id = m.author_id
      WHERE m.id = ?
    `).get(row.reply_to_id) as any;
    if (parent) {
      reply_preview = {
        id: parent.id,
        author_name: parent.display_name || parent.username,
        content: parent.content.slice(0, 90),
      };
    }
  }

  let sticker: CustomAsset | null = null;
  if (row.sticker_id) {
    sticker = (db.prepare(`SELECT * FROM custom_assets WHERE id = ?`).get(row.sticker_id) as CustomAsset | undefined) || null;
  }

  const reactRows = db.prepare(`SELECT emoji, user_id FROM message_reactions WHERE message_id = ?`).all(row.id) as {
    emoji: string;
    user_id: number;
  }[];
  const reactMap = new Map<string, number[]>();
  for (const r of reactRows) {
    if (!reactMap.has(r.emoji)) reactMap.set(r.emoji, []);
    reactMap.get(r.emoji)!.push(r.user_id);
  }
  const reactions = Array.from(reactMap.entries()).map(([emoji, user_ids]) => ({
    emoji,
    count: user_ids.length,
    user_ids,
  }));

  return {
    id: row.id,
    channel_id: row.channel_id,
    conversation_id: row.conversation_id,
    author_id: row.author_id,
    content: row.deleted_at ? '' : row.content,
    reply_to_id: row.reply_to_id,
    reply_preview,
    attachments: row.deleted_at ? [] : JSON.parse(row.attachments_json || '[]'),
    sticker_id: row.sticker_id,
    sticker,
    gif_url: row.deleted_at ? null : row.gif_url,
    is_pinned: row.is_pinned,
    edited_at: row.edited_at,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    author,
    reactions,
  };
}

router.get('/messages', requireAuth, (req: AuthenticatedRequest, res) => {
  const channelId = req.query.channelId ? Number(req.query.channelId) : null;
  const conversationId = req.query.conversationId ? Number(req.query.conversationId) : null;
  const pinnedOnly = req.query.pinned === '1';
  const beforeId = req.query.beforeId ? Number(req.query.beforeId) : null;
  const limit = 50;

  if (channelId) {
    const access = canAccessChannel(req.authUser!.id, channelId);
    if (!access.ok) return res.status(403).json({ error: 'No access to this channel.' });
    const rows = db.prepare(`
      SELECT * FROM messages
      WHERE channel_id = ? AND deleted_at IS NULL
        ${pinnedOnly ? 'AND is_pinned = 1' : ''}
        ${beforeId && Number.isFinite(beforeId) ? 'AND id < ?' : ''}
      ORDER BY id DESC LIMIT ?
    `).all(
      ...(beforeId && Number.isFinite(beforeId) ? [channelId, beforeId, limit + 1] : [channelId, limit + 1])
    ) as any[];
    const hasMore = rows.length > limit;
    const sliced = rows.slice(0, limit).reverse().map(hydrateMessage);
    return res.json({ messages: sliced, hasMore });
  }

  if (conversationId) {
    if (!canAccessConversation(req.authUser!.id, conversationId)) {
      return res.status(403).json({ error: 'No access to this conversation.' });
    }
    const rows = db.prepare(`
      SELECT * FROM messages
      WHERE conversation_id = ? AND deleted_at IS NULL
        ${pinnedOnly ? 'AND is_pinned = 1' : ''}
        ${beforeId && Number.isFinite(beforeId) ? 'AND id < ?' : ''}
      ORDER BY id DESC LIMIT ?
    `).all(
      ...(beforeId && Number.isFinite(beforeId) ? [conversationId, beforeId, limit + 1] : [conversationId, limit + 1])
    ) as any[];
    const hasMore = rows.length > limit;
    const sliced = rows.slice(0, limit).reverse().map(hydrateMessage);
    return res.json({ messages: sliced, hasMore });
  }

  res.status(400).json({ error: 'channelId or conversationId is required.' });
});

router.get('/messages/search', requireAuth, (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) return res.json({ messages: [] });
  const me = req.authUser!.id;
  const rows = db.prepare(`
    SELECT m.* FROM messages m
    LEFT JOIN channels ch ON ch.id = m.channel_id
    LEFT JOIN community_members cm ON cm.community_id = ch.community_id AND cm.user_id = ?
    LEFT JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = ?
    WHERE m.deleted_at IS NULL
      AND m.content LIKE ?
      AND (cm.user_id IS NOT NULL OR cp.user_id IS NOT NULL)
    ORDER BY m.id DESC
    LIMIT 30
  `).all(me, me, `%${q}%`) as any[];

  res.json({ messages: rows.map(hydrateMessage) });
});

router.post('/messages', requireAuth, requireNotTimedOut, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const limitSetting = db.prepare(`SELECT value FROM platform_settings WHERE key = 'rate_limit_msgs_per_min'`).get() as { value: string } | undefined;
  const maxPerMin = Math.max(5, Number(limitSetting?.value || 40));
  if (!checkRateLimit(`msg:${me}`, maxPerMin, 60_000)) {
    return res.status(429).json({ error: 'Message rate limit exceeded. Slow down slightly.' });
  }

  const { channelId, conversationId, content, replyToId, attachments, stickerId, gifUrl } = req.body || {};
  const text = typeof content === 'string' ? content.trim() : '';
  const cleanAttachments = Array.isArray(attachments) ? attachments.slice(0, 5) : [];
  const hasPayload = text.length > 0 || cleanAttachments.length > 0 || Boolean(stickerId) || Boolean(gifUrl);
  if (!hasPayload) {
    return res.status(400).json({ error: 'Message cannot be empty.' });
  }
  if (gifUrl && !isValidSafeUrl(gifUrl)) {
    return res.status(400).json({ error: 'Invalid GIF URL.' });
  }

  let room = '';
  let communityId: number | null = null;

  if (channelId) {
    const chId = Number(channelId);
    const access = canAccessChannel(me, chId);
    if (!access.ok) return res.status(403).json({ error: 'You are not a member of this community.' });
    communityId = access.communityId!;
    const ch = db.prepare(`SELECT type, slowmode_seconds FROM channels WHERE id = ?`).get(chId) as {
      type: string;
      slowmode_seconds: number;
    };
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(communityId) as { owner_id: number | null };
    const roles = db.prepare(`
      SELECT cr.permissions_json FROM community_roles cr
      JOIN community_member_roles cmr ON cmr.role_id = cr.id
      WHERE cmr.community_id = ? AND cmr.user_id = ?
    `).all(communityId, me) as { permissions_json: string }[];
    const canManageMessages = roles.some((r) => {
      const p = JSON.parse(r.permissions_json || '{}');
      return p.manage_messages === true || p.manage_channels === true;
    });

    if (ch.type === 'announcement' && comm.owner_id !== me && req.authUser!.role !== 'owner' && !canManageMessages) {
      return res.status(403).json({ error: 'Only community owners and stewards can post in announcement channels.' });
    }
    const mem = db.prepare(`SELECT muted_until FROM community_members WHERE community_id = ? AND user_id = ?`).get(communityId, me) as {
      muted_until: string | null;
    };
    if (mem?.muted_until && new Date(mem.muted_until).getTime() > Date.now()) {
      return res.status(403).json({ error: `You are timed out in this community until ${mem.muted_until}.` });
    }
    if ((ch.slowmode_seconds || 0) > 0 && comm.owner_id !== me && req.authUser!.role !== 'owner' && !canManageMessages) {
      const lastMsg = db
        .prepare(`SELECT created_at FROM messages WHERE channel_id = ? AND author_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`)
        .get(chId, me) as { created_at: string } | undefined;
      if (lastMsg?.created_at) {
        const tsStr = lastMsg.created_at.includes('T') ? lastMsg.created_at : lastMsg.created_at.replace(' ', 'T') + 'Z';
        const elapsedSec = (Date.now() - new Date(tsStr).getTime()) / 1000;
        if (elapsedSec >= 0 && elapsedSec < ch.slowmode_seconds) {
          const waitSec = Math.ceil(ch.slowmode_seconds - elapsedSec);
          return res.status(429).json({
            error: `Slowmode active: please wait ${waitSec}s before sending another message.`,
            retryAfterSeconds: waitSec,
          });
        }
      }
    }
    room = `channel:${chId}`;
  } else if (conversationId) {
    const convId = Number(conversationId);
    if (!canAccessConversation(me, convId)) {
      return res.status(403).json({ error: 'No access to this conversation.' });
    }
    const conv = db.prepare(`SELECT type FROM conversations WHERE id = ?`).get(convId) as { type: string } | undefined;
    if (conv?.type === 'dm') {
      const other = db
        .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ? LIMIT 1`)
        .get(convId, me) as { user_id: number } | undefined;
      if (other) {
        const iBlocked = db
          .prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`)
          .get(me, other.user_id);
        if (iBlocked) {
          return res.status(403).json({
            error: 'You blocked this user. Unblock them before sending messages.',
            code: 'DM_BLOCKED_BY_ME',
          });
        }
        const theyBlocked = db
          .prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`)
          .get(other.user_id, me);
        if (theyBlocked) {
          return res.status(403).json({
            error: 'Message could not be delivered because this user has blocked you.',
            code: 'DM_BLOCKED_BY_OTHER',
          });
        }
      }
    }
    room = `conv:${convId}`;
  } else {
    return res.status(400).json({ error: 'Target channel or conversation required.' });
  }

  const info = db.prepare(`
    INSERT INTO messages (channel_id, conversation_id, author_id, content, reply_to_id, attachments_json, sticker_id, gif_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    channelId ? Number(channelId) : null,
    conversationId ? Number(conversationId) : null,
    me,
    text.slice(0, 4000),
    replyToId ? Number(replyToId) : null,
    JSON.stringify(cleanAttachments),
    stickerId ? Number(stickerId) : null,
    gifUrl || null
  );

  const inserted = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(info.lastInsertRowid);
  const message = hydrateMessage(inserted);

  realtimeHub.broadcastRoom(room, 'message:created', { room, message });

  // Notifications for DMs & @mentions
  if (conversationId) {
    const others = db.prepare(`
      SELECT user_id, is_muted FROM conversation_participants WHERE conversation_id = ? AND user_id != ?
    `).all(Number(conversationId), me) as { user_id: number; is_muted: number }[];
    for (const o of others) {
      const blockedByRecipient = db
        .prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`)
        .get(o.user_id, me);
      if (blockedByRecipient) continue;
      realtimeHub.sendToUser(o.user_id, 'conversation:message', { conversationId: Number(conversationId), message });
      if (!o.is_muted) {
        db.prepare(`
          INSERT INTO notifications (user_id, type, title, body, link_target)
          VALUES (?, 'dm', ?, ?, ?)
        `).run(o.user_id, `Message from ${req.authUser!.profile.display_name}`, text.slice(0, 120) || 'Sent an attachment', `conv:${conversationId}`);
        realtimeHub.sendToUser(o.user_id, 'notification:new', { type: 'dm', conversationId: Number(conversationId) });
      }
    }
  } else if (channelId && text.includes('@')) {
    const mentionMatches = text.match(/@([a-zA-Z0-9_.-]{3,24})/g) || [];
    for (const m of mentionMatches.slice(0, 5)) {
      const uname = m.slice(1);
      const target = db.prepare(`SELECT id FROM users WHERE username = ?`).get(uname) as { id: number } | undefined;
      if (target && target.id !== me) {
        db.prepare(`
          INSERT INTO notifications (user_id, type, title, body, link_target)
          VALUES (?, 'mention', ?, ?, ?)
        `).run(target.id, `${req.authUser!.profile.display_name} mentioned you`, text.slice(0, 120), `channel:${channelId}`);
        realtimeHub.sendToUser(target.id, 'notification:new', { type: 'mention', channelId: Number(channelId) });
      }
    }
  }

  res.status(201).json({ message });
});

router.patch('/messages/:id', requireAuth, requireNotTimedOut, (req: AuthenticatedRequest, res) => {
  const msgId = Number(req.params.id);
  const { content } = req.body || {};
  if (typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({ error: 'Edited message cannot be empty.' });
  }
  const existing = db.prepare(`SELECT * FROM messages WHERE id = ? AND deleted_at IS NULL`).get(msgId) as any;
  if (!existing) return res.status(404).json({ error: 'Message not found.' });
  if (existing.author_id !== req.authUser!.id) {
    return res.status(403).json({ error: 'You can only edit your own messages.' });
  }

  db.prepare(`UPDATE messages SET content = ?, edited_at = datetime('now') WHERE id = ?`).run(content.trim().slice(0, 4000), msgId);
  const updated = hydrateMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId));
  const room = existing.channel_id ? `channel:${existing.channel_id}` : `conv:${existing.conversation_id}`;
  realtimeHub.broadcastRoom(room, 'message:updated', { room, message: updated });
  res.json({ message: updated });
});

router.delete('/messages/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const msgId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM messages WHERE id = ? AND deleted_at IS NULL`).get(msgId) as any;
  if (!existing) return res.status(404).json({ error: 'Message not found.' });

  const me = req.authUser!;
  let allowed = existing.author_id === me.id || hasModPermission(me, 'can_delete_messages');
  let modReason = false;

  if (!allowed && existing.channel_id) {
    const ch = db.prepare(`SELECT community_id FROM channels WHERE id = ?`).get(existing.channel_id) as { community_id: number };
    const comm = db.prepare(`SELECT owner_id FROM communities WHERE id = ?`).get(ch.community_id) as { owner_id: number | null };
    if (comm.owner_id === me.id) allowed = true;
    else {
      const roles = db.prepare(`
        SELECT cr.permissions_json FROM community_roles cr
        JOIN community_member_roles cmr ON cmr.role_id = cr.id
        WHERE cmr.community_id = ? AND cmr.user_id = ?
      `).all(ch.community_id, me.id) as { permissions_json: string }[];
      if (roles.some((r) => JSON.parse(r.permissions_json || '{}').manage_messages === true)) {
        allowed = true;
      }
    }
  } else if (existing.author_id !== me.id && hasModPermission(me, 'can_delete_messages')) {
    modReason = true;
  }

  if (!allowed) {
    return res.status(403).json({ error: 'You do not have permission to delete this message.' });
  }

  db.prepare(`UPDATE messages SET deleted_at = datetime('now') WHERE id = ?`).run(msgId);
  if (modReason) {
    logModAction({
      moderatorId: me.id,
      targetUserId: existing.author_id,
      action: 'delete_message',
      reason: 'Deleted inappropriate message',
      metadata: { messageId: msgId },
    });
  }

  const room = existing.channel_id ? `channel:${existing.channel_id}` : `conv:${existing.conversation_id}`;
  realtimeHub.broadcastRoom(room, 'message:deleted', { room, messageId: msgId });
  res.json({ ok: true });
});

router.post('/messages/:id/pin', requireAuth, (req: AuthenticatedRequest, res) => {
  const msgId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM messages WHERE id = ? AND deleted_at IS NULL`).get(msgId) as any;
  if (!existing) return res.status(404).json({ error: 'Message not found.' });
  const nextVal = existing.is_pinned ? 0 : 1;
  db.prepare(`UPDATE messages SET is_pinned = ? WHERE id = ?`).run(nextVal, msgId);
  const updated = hydrateMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId));
  const room = existing.channel_id ? `channel:${existing.channel_id}` : `conv:${existing.conversation_id}`;
  realtimeHub.broadcastRoom(room, 'message:updated', { room, message: updated });
  res.json({ message: updated });
});

router.post('/messages/:id/react', requireAuth, requireNotTimedOut, (req: AuthenticatedRequest, res) => {
  const msgId = Number(req.params.id);
  const { emoji } = req.body || {};
  if (typeof emoji !== 'string' || !emoji.trim()) {
    return res.status(400).json({ error: 'Emoji required.' });
  }
  const cleanEmoji = emoji.trim().slice(0, 32);
  const existing = db.prepare(`SELECT * FROM messages WHERE id = ? AND deleted_at IS NULL`).get(msgId) as any;
  if (!existing) return res.status(404).json({ error: 'Message not found.' });

  const has = db.prepare(`SELECT id FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`).get(
    msgId, req.authUser!.id, cleanEmoji
  ) as { id: number } | undefined;

  if (has) {
    db.prepare(`DELETE FROM message_reactions WHERE id = ?`).run(has.id);
  } else {
    db.prepare(`INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)`).run(
      msgId, req.authUser!.id, cleanEmoji
    );
  }

  const updated = hydrateMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId));
  const room = existing.channel_id ? `channel:${existing.channel_id}` : `conv:${existing.conversation_id}`;
  realtimeHub.broadcastRoom(room, 'message:updated', { room, message: updated });
  res.json({ message: updated });
});

export default router;
