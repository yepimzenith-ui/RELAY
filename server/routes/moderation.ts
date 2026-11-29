import { Router } from 'express';
import { db } from '../db.ts';
import {
  AuthenticatedRequest,
  hasModPermission,
  hydratePublicUser,
  logModAction,
  requireAuth,
  requireModPermission,
  requireStaff,
} from '../auth.ts';
import { realtimeHub } from '../ws.ts';

const router = Router();

// Users can submit reports against accounts or messages
router.post('/reports', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const { targetUserId, targetMessageId, communityId, category, description } = req.body || {};
  if (typeof category !== 'string' || !category.trim() || typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'Report category and description are required.' });
  }
  const info = db.prepare(`
    INSERT INTO reports (reporter_id, target_user_id, target_message_id, community_id, category, description, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(
    me,
    targetUserId ? Number(targetUserId) : null,
    targetMessageId ? Number(targetMessageId) : null,
    communityId ? Number(communityId) : null,
    category.trim().slice(0, 50),
    description.trim().slice(0, 1000)
  );
  res.status(201).json({ reportId: info.lastInsertRowid });
});

// Users can view their own active enforcements and submit appeals
router.get('/my-enforcements', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const enforcements = db.prepare(`
    SELECT e.*, u.username as moderator_username
    FROM enforcements e
    JOIN users u ON u.id = e.moderator_id
    WHERE e.user_id = ?
    ORDER BY e.id DESC
  `).all(me);
  const appeals = db.prepare(`
    SELECT a.*, e.type as enforcement_type, e.reason as enforcement_reason
    FROM appeals a
    JOIN enforcements e ON e.id = a.enforcement_id
    WHERE a.user_id = ?
    ORDER BY a.id DESC
  `).all(me);
  res.json({ enforcements, appeals });
});

router.post('/appeals', requireAuth, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!.id;
  const { enforcementId, reason } = req.body || {};
  if (!enforcementId || typeof reason !== 'string' || reason.trim().length < 5) {
    return res.status(400).json({ error: 'Select an enforcement record and provide an appeal reason (min 5 chars).' });
  }
  const enf = db.prepare(`SELECT * FROM enforcements WHERE id = ? AND user_id = ?`).get(Number(enforcementId), me) as any;
  if (!enf) return res.status(404).json({ error: 'Enforcement record not found.' });
  const existing = db.prepare(`SELECT id FROM appeals WHERE enforcement_id = ? AND status = 'pending'`).get(enf.id);
  if (existing) return res.status(409).json({ error: 'An appeal for this decision is already pending.' });

  const info = db.prepare(`
    INSERT INTO appeals (user_id, enforcement_id, reason, status)
    VALUES (?, ?, ?, 'pending')
  `).run(me, enf.id, reason.trim().slice(0, 1000));
  res.status(201).json({ appealId: info.lastInsertRowid });
});

// STAFF MODERATION DASHBOARD
router.get('/moderation/overview', requireAuth, requireStaff, (_req, res) => {
  const onlineIds = realtimeHub.getOnlineUserIds();
  const totalUsers = (db.prepare(`SELECT COUNT(*) as c FROM users`).get() as { c: number }).c;
  const totalCommunities = (db.prepare(`SELECT COUNT(*) as c FROM communities`).get() as { c: number }).c;
  const pendingReports = (db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status IN ('pending', 'investigating')`).get() as { c: number }).c;
  const activeBans = (db.prepare(`SELECT COUNT(*) as c FROM users WHERE account_status = 'banned'`).get() as { c: number }).c;
  const activeSuspensions = (db.prepare(`SELECT COUNT(*) as c FROM users WHERE account_status = 'suspended'`).get() as { c: number }).c;
  const pendingAppeals = (db.prepare(`SELECT COUNT(*) as c FROM appeals WHERE status = 'pending'`).get() as { c: number }).c;

  const recentLogs = db.prepare(`
    SELECT ml.*, m.username as moderator_username, t.username as target_username
    FROM moderation_logs ml
    JOIN users m ON m.id = ml.moderator_id
    LEFT JOIN users t ON t.id = ml.target_user_id
    ORDER BY ml.id DESC LIMIT 15
  `).all();

  res.json({
    stats: {
      totalUsers,
      onlineUsers: onlineIds.size,
      totalCommunities,
      pendingReports,
      activeBans,
      activeSuspensions,
      pendingAppeals,
    },
    recentLogs,
  });
});

router.get('/moderation/users', requireAuth, requireStaff, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const online = realtimeHub.getOnlineUserIds();
  const rows = db.prepare(`
    SELECT u.id FROM users u
    JOIN profiles p ON p.user_id = u.id
    WHERE u.username LIKE ? OR p.display_name LIKE ? OR u.email LIKE ?
    ORDER BY u.id DESC LIMIT 40
  `).all(`%${q}%`, `%${q}%`, `%${q}%`) as { id: number }[];
  const users = rows.map((r) => hydratePublicUser(r.id, online)).filter(Boolean);
  res.json({ users });
});

router.get('/moderation/users/:id/history', requireAuth, requireStaff, (req, res) => {
  const uid = Number(req.params.id);
  const enforcements = db.prepare(`
    SELECT e.*, u.username as moderator_username
    FROM enforcements e
    JOIN users u ON u.id = e.moderator_id
    WHERE e.user_id = ?
    ORDER BY e.id DESC
  `).all(uid);
  const reports = db.prepare(`
    SELECT r.*, rep.username as reporter_username
    FROM reports r
    JOIN users rep ON rep.id = r.reporter_id
    WHERE r.target_user_id = ?
    ORDER BY r.id DESC
  `).all(uid);
  res.json({ enforcements, reports });
});

function attachConversationParticipants(messages: any[]) {
  const convIds = Array.from(
    new Set(messages.map((m) => m.conversation_id).filter((id): id is number => Boolean(id)))
  );
  if (convIds.length === 0) return messages;
  const placeholders = convIds.map(() => '?').join(', ');
  const partRows = db
    .prepare(
      `
      SELECT cp.conversation_id, u.id, u.username, p.display_name
      FROM conversation_participants cp
      JOIN users u ON u.id = cp.user_id
      LEFT JOIN profiles p ON p.user_id = cp.user_id
      WHERE cp.conversation_id IN (${placeholders})
      ORDER BY u.username ASC
    `
    )
    .all(...convIds) as { conversation_id: number; id: number; username: string; display_name: string | null }[];

  const byConv = new Map<number, { id: number; username: string; display_name: string | null }[]>();
  for (const r of partRows) {
    if (!byConv.has(r.conversation_id)) byConv.set(r.conversation_id, []);
    byConv.get(r.conversation_id)!.push({ id: r.id, username: r.username, display_name: r.display_name });
  }
  return messages.map((m) => ({
    ...m,
    conversation_participants: m.conversation_id ? byConv.get(m.conversation_id) || [] : [],
  }));
}

router.get('/moderation/users/:id/messages', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const uid = Number(req.params.id);
  if (!Number.isFinite(uid)) return res.status(400).json({ error: 'Invalid user ID.' });
  const rawMessages = db.prepare(`
    SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
           m.gif_url, m.deleted_at, m.created_at,
           u.username as author_username, p.display_name as author_display_name,
           ch.name as channel_name, cm.name as community_name, conv.type as conversation_type, conv.name as conversation_name
    FROM messages m
    JOIN users u ON u.id = m.author_id
    LEFT JOIN profiles p ON p.user_id = m.author_id
    LEFT JOIN channels ch ON ch.id = m.channel_id
    LEFT JOIN communities cm ON cm.id = ch.community_id
    LEFT JOIN conversations conv ON conv.id = m.conversation_id
    WHERE m.author_id = ?
    ORDER BY m.id DESC
    LIMIT 50
  `).all(uid);
  res.json({ messages: attachConversationParticipants(rawMessages) });
});

router.get('/moderation/messages', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const scope = req.query.scope === 'channels' || req.query.scope === 'dms' ? req.query.scope : 'all';
  const userId = req.query.userId ? Number(req.query.userId) : null;
  const beforeId = req.query.beforeId ? Number(req.query.beforeId) : null;
  const rawLimit = req.query.limit ? Number(req.query.limit) : 50;
  const limit = Number.isFinite(rawLimit) ? Math.min(80, Math.max(1, rawLimit)) : 50;

  const whereClauses: string[] = ['1=1'];
  const params: any[] = [];

  if (scope === 'channels') {
    whereClauses.push('m.channel_id IS NOT NULL');
  } else if (scope === 'dms') {
    whereClauses.push('m.conversation_id IS NOT NULL');
  }

  if (userId && Number.isFinite(userId)) {
    whereClauses.push('m.author_id = ?');
    params.push(userId);
  }

  if (beforeId && Number.isFinite(beforeId)) {
    whereClauses.push('m.id < ?');
    params.push(beforeId);
  }

  if (q.length > 0) {
    const like = `%${q.replace(/^@/, '')}%`;
    whereClauses.push('(m.content LIKE ? OR u.username LIKE ? OR p.display_name LIKE ?)');
    params.push(like, like, like);
  }

  const rows = db
    .prepare(
      `
      SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
             m.gif_url, m.deleted_at, m.created_at,
             u.username as author_username, p.display_name as author_display_name,
             ch.name as channel_name, cm.name as community_name,
             conv.type as conversation_type, conv.name as conversation_name
      FROM messages m
      JOIN users u ON u.id = m.author_id
      LEFT JOIN profiles p ON p.user_id = m.author_id
      LEFT JOIN channels ch ON ch.id = m.channel_id
      LEFT JOIN communities cm ON cm.id = ch.community_id
      LEFT JOIN conversations conv ON conv.id = m.conversation_id
      WHERE ${whereClauses.join(' AND ')}
      ORDER BY m.id DESC
      LIMIT ?
    `
    )
    .all(...params, limit + 1) as any[];

  const hasMore = rows.length > limit;
  const sliced = rows.slice(0, limit);
  res.json({ messages: attachConversationParticipants(sliced), hasMore });
});

router.get('/moderation/conversations', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^@/, '') : '';
  const rawLimit = req.query.limit ? Number(req.query.limit) : 30;
  const limit = Number.isFinite(rawLimit) ? Math.min(60, Math.max(1, rawLimit)) : 30;

  let rows: any[];
  if (q.length > 0) {
    const like = `%${q}%`;
    rows = db
      .prepare(
        `
        SELECT DISTINCT conv.id, conv.type, conv.name, conv.created_at,
               (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = conv.id) as message_count,
               (SELECT MAX(m.id) FROM messages m WHERE m.conversation_id = conv.id) as last_message_id
        FROM conversations conv
        LEFT JOIN conversation_participants cp ON cp.conversation_id = conv.id
        LEFT JOIN users u ON u.id = cp.user_id
        LEFT JOIN profiles p ON p.user_id = cp.user_id
        WHERE conv.name LIKE ? OR u.username LIKE ? OR p.display_name LIKE ?
        ORDER BY COALESCE(last_message_id, 0) DESC, conv.id DESC
        LIMIT ?
      `
      )
      .all(like, like, like, limit);
  } else {
    rows = db
      .prepare(
        `
        SELECT conv.id, conv.type, conv.name, conv.created_at,
               (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = conv.id) as message_count,
               (SELECT MAX(m.id) FROM messages m WHERE m.conversation_id = conv.id) as last_message_id
        FROM conversations conv
        ORDER BY COALESCE(last_message_id, 0) DESC, conv.id DESC
        LIMIT ?
      `
      )
      .all(limit);
  }

  const convIds = rows.map((r) => r.id);
  const partMap = new Map<number, { id: number; username: string; display_name: string | null }[]>();
  const lastMsgMap = new Map<number, any>();

  if (convIds.length > 0) {
    const placeholders = convIds.map(() => '?').join(', ');
    const partRows = db
      .prepare(
        `
        SELECT cp.conversation_id, u.id, u.username, p.display_name
        FROM conversation_participants cp
        JOIN users u ON u.id = cp.user_id
        LEFT JOIN profiles p ON p.user_id = cp.user_id
        WHERE cp.conversation_id IN (${placeholders})
        ORDER BY u.username ASC
      `
      )
      .all(...convIds) as any[];
    for (const p of partRows) {
      if (!partMap.has(p.conversation_id)) partMap.set(p.conversation_id, []);
      partMap.get(p.conversation_id)!.push({ id: p.id, username: p.username, display_name: p.display_name });
    }

    const lastMsgIds = rows.map((r) => r.last_message_id).filter((id): id is number => Boolean(id));
    if (lastMsgIds.length > 0) {
      const mPlaceholders = lastMsgIds.map(() => '?').join(', ');
      const mRows = db
        .prepare(
          `
          SELECT m.id, m.conversation_id, m.content, m.attachments_json, m.gif_url, m.deleted_at, m.created_at, u.username as author_username
          FROM messages m
          JOIN users u ON u.id = m.author_id
          WHERE m.id IN (${mPlaceholders})
        `
        )
        .all(...lastMsgIds) as any[];
      for (const m of mRows) lastMsgMap.set(m.conversation_id, m);
    }
  }

  const conversations = rows.map((c) => ({
    ...c,
    participants: partMap.get(c.id) || [],
    last_message: lastMsgMap.get(c.id) || null,
  }));

  res.json({ conversations });
});

router.get('/moderation/thread', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const channelId = req.query.channelId ? Number(req.query.channelId) : null;
  const conversationId = req.query.conversationId ? Number(req.query.conversationId) : null;
  const aroundMessageId = req.query.aroundMessageId ? Number(req.query.aroundMessageId) : null;
  const rawLimit = req.query.limit ? Number(req.query.limit) : 60;
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(10, rawLimit)) : 60;

  if (channelId && Number.isFinite(channelId)) {
    const ch = db
      .prepare(
        `
        SELECT ch.id, ch.name, cm.name as community_name
        FROM channels ch
        LEFT JOIN communities cm ON cm.id = ch.community_id
        WHERE ch.id = ?
      `
      )
      .get(channelId) as { id: number; name: string; community_name: string | null } | undefined;
    if (!ch) return res.status(404).json({ error: 'Channel not found.' });

    let rows: any[];
    if (aroundMessageId && Number.isFinite(aroundMessageId)) {
      const half = Math.floor(limit / 2);
      const before = db
        .prepare(
          `
          SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
                 m.gif_url, m.deleted_at, m.created_at,
                 u.username as author_username, p.display_name as author_display_name,
                 ch.name as channel_name, cm.name as community_name
          FROM messages m
          JOIN users u ON u.id = m.author_id
          LEFT JOIN profiles p ON p.user_id = m.author_id
          LEFT JOIN channels ch ON ch.id = m.channel_id
          LEFT JOIN communities cm ON cm.id = ch.community_id
          WHERE m.channel_id = ? AND m.id <= ?
          ORDER BY m.id DESC LIMIT ?
        `
        )
        .all(channelId, aroundMessageId, half) as any[];
      const after = db
        .prepare(
          `
          SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
                 m.gif_url, m.deleted_at, m.created_at,
                 u.username as author_username, p.display_name as author_display_name,
                 ch.name as channel_name, cm.name as community_name
          FROM messages m
          JOIN users u ON u.id = m.author_id
          LEFT JOIN profiles p ON p.user_id = m.author_id
          LEFT JOIN channels ch ON ch.id = m.channel_id
          LEFT JOIN communities cm ON cm.id = ch.community_id
          WHERE m.channel_id = ? AND m.id > ?
          ORDER BY m.id ASC LIMIT ?
        `
        )
        .all(channelId, aroundMessageId, half) as any[];
      rows = [...before.reverse(), ...after];
    } else {
      rows = (
        db
          .prepare(
            `
            SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
                   m.gif_url, m.deleted_at, m.created_at,
                   u.username as author_username, p.display_name as author_display_name,
                   ch.name as channel_name, cm.name as community_name
            FROM messages m
            JOIN users u ON u.id = m.author_id
            LEFT JOIN profiles p ON p.user_id = m.author_id
            LEFT JOIN channels ch ON ch.id = m.channel_id
            LEFT JOIN communities cm ON cm.id = ch.community_id
            WHERE m.channel_id = ?
            ORDER BY m.id DESC LIMIT ?
          `
          )
          .all(channelId, limit) as any[]
      ).reverse();
    }

    return res.json({
      thread: {
        type: 'channel',
        channelId: ch.id,
        channelName: ch.name,
        communityName: ch.community_name,
      },
      messages: rows,
    });
  }

  if (conversationId && Number.isFinite(conversationId)) {
    const conv = db.prepare(`SELECT id, type, name FROM conversations WHERE id = ?`).get(conversationId) as
      | { id: number; type: string; name: string | null }
      | undefined;
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

    const participants = db
      .prepare(
        `
        SELECT u.id, u.username, p.display_name
        FROM conversation_participants cp
        JOIN users u ON u.id = cp.user_id
        LEFT JOIN profiles p ON p.user_id = cp.user_id
        WHERE cp.conversation_id = ?
        ORDER BY u.username ASC
      `
      )
      .all(conversationId);

    let rows: any[];
    if (aroundMessageId && Number.isFinite(aroundMessageId)) {
      const half = Math.floor(limit / 2);
      const before = db
        .prepare(
          `
          SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
                 m.gif_url, m.deleted_at, m.created_at,
                 u.username as author_username, p.display_name as author_display_name,
                 conv.type as conversation_type, conv.name as conversation_name
          FROM messages m
          JOIN users u ON u.id = m.author_id
          LEFT JOIN profiles p ON p.user_id = m.author_id
          LEFT JOIN conversations conv ON conv.id = m.conversation_id
          WHERE m.conversation_id = ? AND m.id <= ?
          ORDER BY m.id DESC LIMIT ?
        `
        )
        .all(conversationId, aroundMessageId, half) as any[];
      const after = db
        .prepare(
          `
          SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
                 m.gif_url, m.deleted_at, m.created_at,
                 u.username as author_username, p.display_name as author_display_name,
                 conv.type as conversation_type, conv.name as conversation_name
          FROM messages m
          JOIN users u ON u.id = m.author_id
          LEFT JOIN profiles p ON p.user_id = m.author_id
          LEFT JOIN conversations conv ON conv.id = m.conversation_id
          WHERE m.conversation_id = ? AND m.id > ?
          ORDER BY m.id ASC LIMIT ?
        `
        )
        .all(conversationId, aroundMessageId, half) as any[];
      rows = [...before.reverse(), ...after];
    } else {
      rows = (
        db
          .prepare(
            `
            SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
                   m.gif_url, m.deleted_at, m.created_at,
                   u.username as author_username, p.display_name as author_display_name,
                   conv.type as conversation_type, conv.name as conversation_name
            FROM messages m
            JOIN users u ON u.id = m.author_id
            LEFT JOIN profiles p ON p.user_id = m.author_id
            LEFT JOIN conversations conv ON conv.id = m.conversation_id
            WHERE m.conversation_id = ?
            ORDER BY m.id DESC LIMIT ?
          `
          )
          .all(conversationId, limit) as any[]
      ).reverse();
    }

    return res.json({
      thread: {
        type: 'conversation',
        conversationId: conv.id,
        conversationType: conv.type,
        conversationName: conv.name,
        participants,
      },
      messages: attachConversationParticipants(rows),
    });
  }

  res.status(400).json({ error: 'channelId or conversationId is required.' });
});

router.get('/moderation/reports', requireAuth, requireModPermission('can_review_reports'), (_req, res) => {
  const reports = db.prepare(`
    SELECT r.*,
           rep.username as reporter_username,
           tgt.username as target_username,
           tgt.account_status as target_account_status,
           tgt.role as target_role,
           modu.username as assigned_mod_username,
           msg.content as message_excerpt,
           msg.attachments_json as message_attachments_json,
           msg.gif_url as message_gif_url,
           msg.created_at as message_created_at,
           msg.deleted_at as message_deleted_at,
           msg.channel_id as message_channel_id,
           msg.conversation_id as message_conversation_id,
           ch.name as message_channel_name,
           cm.name as message_community_name
    FROM reports r
    JOIN users rep ON rep.id = r.reporter_id
    LEFT JOIN users tgt ON tgt.id = r.target_user_id
    LEFT JOIN users modu ON modu.id = r.assigned_mod_id
    LEFT JOIN messages msg ON msg.id = r.target_message_id
    LEFT JOIN channels ch ON ch.id = msg.channel_id
    LEFT JOIN communities cm ON cm.id = ch.community_id
    ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END, r.id DESC
    LIMIT 100
  `).all();
  res.json({ reports });
});

router.get('/moderation/reports/:id/context', requireAuth, requireModPermission('can_review_reports'), (req, res) => {
  const reportId = Number(req.params.id);
  const report = db.prepare(`
    SELECT r.*, rep.username as reporter_username, tgt.username as target_username
    FROM reports r
    JOIN users rep ON rep.id = r.reporter_id
    LEFT JOIN users tgt ON tgt.id = r.target_user_id
    WHERE r.id = ?
  `).get(reportId) as any;
  if (!report) return res.status(404).json({ error: 'Report not found.' });

  let reportedMessage: any = null;
  let surroundingMessages: any[] = [];
  if (report.target_message_id) {
    reportedMessage = db.prepare(`
      SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
             m.gif_url, m.deleted_at, m.created_at,
             u.username as author_username, p.display_name as author_display_name,
             ch.name as channel_name, cm.name as community_name, conv.type as conversation_type
      FROM messages m
      JOIN users u ON u.id = m.author_id
      LEFT JOIN profiles p ON p.user_id = m.author_id
      LEFT JOIN channels ch ON ch.id = m.channel_id
      LEFT JOIN communities cm ON cm.id = ch.community_id
      LEFT JOIN conversations conv ON conv.id = m.conversation_id
      WHERE m.id = ?
    `).get(report.target_message_id) || null;

    if (reportedMessage?.channel_id) {
      const before = db.prepare(`
        SELECT m.id, m.author_id, m.content, m.attachments_json, m.gif_url, m.deleted_at, m.created_at,
               u.username as author_username, p.display_name as author_display_name
        FROM messages m
        JOIN users u ON u.id = m.author_id
        LEFT JOIN profiles p ON p.user_id = m.author_id
        WHERE m.channel_id = ? AND m.id < ?
        ORDER BY m.id DESC LIMIT 5
      `).all(reportedMessage.channel_id, reportedMessage.id) as any[];
      const after = db.prepare(`
        SELECT m.id, m.author_id, m.content, m.attachments_json, m.gif_url, m.deleted_at, m.created_at,
               u.username as author_username, p.display_name as author_display_name
        FROM messages m
        JOIN users u ON u.id = m.author_id
        LEFT JOIN profiles p ON p.user_id = m.author_id
        WHERE m.channel_id = ? AND m.id > ?
        ORDER BY m.id ASC LIMIT 5
      `).all(reportedMessage.channel_id, reportedMessage.id) as any[];
      surroundingMessages = [...before.reverse(), reportedMessage, ...after];
    } else if (reportedMessage?.conversation_id) {
      const before = db.prepare(`
        SELECT m.id, m.author_id, m.content, m.attachments_json, m.gif_url, m.deleted_at, m.created_at,
               u.username as author_username, p.display_name as author_display_name
        FROM messages m
        JOIN users u ON u.id = m.author_id
        LEFT JOIN profiles p ON p.user_id = m.author_id
        WHERE m.conversation_id = ? AND m.id < ?
        ORDER BY m.id DESC LIMIT 5
      `).all(reportedMessage.conversation_id, reportedMessage.id) as any[];
      const after = db.prepare(`
        SELECT m.id, m.author_id, m.content, m.attachments_json, m.gif_url, m.deleted_at, m.created_at,
               u.username as author_username, p.display_name as author_display_name
        FROM messages m
        JOIN users u ON u.id = m.author_id
        LEFT JOIN profiles p ON p.user_id = m.author_id
        WHERE m.conversation_id = ? AND m.id > ?
        ORDER BY m.id ASC LIMIT 5
      `).all(reportedMessage.conversation_id, reportedMessage.id) as any[];
      surroundingMessages = [...before.reverse(), reportedMessage, ...after];
    }
  }

  let targetUserMessages: any[] = [];
  if (report.target_user_id) {
    targetUserMessages = db.prepare(`
      SELECT m.id, m.channel_id, m.conversation_id, m.author_id, m.content, m.attachments_json,
             m.gif_url, m.deleted_at, m.created_at,
             u.username as author_username, p.display_name as author_display_name,
             ch.name as channel_name, cm.name as community_name, conv.type as conversation_type
      FROM messages m
      JOIN users u ON u.id = m.author_id
      LEFT JOIN profiles p ON p.user_id = m.author_id
      LEFT JOIN channels ch ON ch.id = m.channel_id
      LEFT JOIN communities cm ON cm.id = ch.community_id
      LEFT JOIN conversations conv ON conv.id = m.conversation_id
      WHERE m.author_id = ?
      ORDER BY m.id DESC
      LIMIT 20
    `).all(report.target_user_id);
  }

  res.json({
    report,
    reportedMessage: reportedMessage ? attachConversationParticipants([reportedMessage])[0] : null,
    surroundingMessages: attachConversationParticipants(surroundingMessages),
    targetUserMessages: attachConversationParticipants(targetUserMessages),
  });
});

router.delete('/moderation/messages/:id', requireAuth, requireModPermission('can_delete_messages'), (req: AuthenticatedRequest, res) => {
  const msgId = Number(req.params.id);
  const msg = db.prepare(`SELECT id, author_id, channel_id, conversation_id, content, deleted_at FROM messages WHERE id = ?`).get(msgId) as any;
  if (!msg) return res.status(404).json({ error: 'Message not found.' });
  if (!msg.deleted_at) {
    db.prepare(`UPDATE messages SET deleted_at = datetime('now') WHERE id = ?`).run(msgId);
    const room = msg.channel_id ? `channel:${msg.channel_id}` : msg.conversation_id ? `conv:${msg.conversation_id}` : null;
    if (room) {
      realtimeHub.broadcastRoom(room, 'message:deleted', { room, messageId: msgId });
    }
    logModAction({
      moderatorId: req.authUser!.id,
      targetUserId: msg.author_id,
      action: 'delete_reported_message',
      reason: `Deleted message #${msgId}: ${(msg.content || '').slice(0, 120)}`,
    });
  }
  res.json({ ok: true });
});

router.delete('/moderation/users/:id', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!;
  const targetId = Number(req.params.id);
  if (!Number.isFinite(targetId)) return res.status(400).json({ error: 'Invalid user ID.' });
  if (targetId === me.id) return res.status(403).json({ error: 'You cannot delete your own account from moderation.' });

  const target = db.prepare(`SELECT id, username, role FROM users WHERE id = ?`).get(targetId) as
    | { id: number; username: string; role: string }
    | undefined;
  if (!target) return res.status(404).json({ error: 'Account not found.' });
  if (target.role === 'owner') return res.status(403).json({ error: 'Platform Owner accounts cannot be deleted.' });

  if (me.role !== 'owner') {
    if (!hasModPermission(me, 'can_ban_users') || !hasModPermission(me, 'can_suspend_accounts')) {
      return res.status(403).json({ error: 'Missing required permissions (Ban Users and Suspend Accounts) to delete accounts.' });
    }
    if (target.role === 'moderator') {
      return res.status(403).json({ error: 'Only the Platform Owner can delete a moderator account.' });
    }
  }

  const rawReason = typeof req.body?.reason === 'string' && req.body.reason.trim()
    ? req.body.reason.trim().slice(0, 240)
    : 'Account permanently deleted by platform administration';

  db.transaction(() => {
    db.prepare(`UPDATE communities SET owner_id = NULL WHERE owner_id = ?`).run(targetId);
    db.prepare(`UPDATE conversations SET owner_id = NULL WHERE owner_id = ?`).run(targetId);
    db.prepare(`UPDATE badges SET created_by = NULL WHERE created_by = ?`).run(targetId);
    db.prepare(`UPDATE user_badges SET awarded_by = NULL WHERE awarded_by = ?`).run(targetId);
    db.prepare(`UPDATE moderator_permissions SET updated_by = NULL WHERE updated_by = ?`).run(targetId);
    db.prepare(`UPDATE platform_settings SET updated_by = NULL WHERE updated_by = ?`).run(targetId);
    db.prepare(`UPDATE account_recovery_requests SET resolved_by = NULL WHERE resolved_by = ?`).run(targetId);
    db.prepare(`UPDATE enforcements SET revoked_by = NULL WHERE revoked_by = ?`).run(targetId);
    db.prepare(`UPDATE appeals SET reviewed_by = NULL WHERE reviewed_by = ?`).run(targetId);
    db.prepare(`UPDATE enforcements SET moderator_id = ? WHERE moderator_id = ?`).run(me.id, targetId);
    db.prepare(`UPDATE moderation_logs SET moderator_id = ? WHERE moderator_id = ?`).run(me.id, targetId);

    logModAction({
      moderatorId: me.id,
      targetUserId: null,
      action: 'delete_account',
      reason: `Deleted account @${target.username} (#${targetId}): ${rawReason}`,
      metadata: { deletedUserId: targetId, deletedUsername: target.username },
    });

    db.prepare(`DELETE FROM users WHERE id = ?`).run(targetId);
  })();

  realtimeHub.sendToUser(targetId, 'enforcement:updated', { type: 'account_deleted', reason: rawReason });
  realtimeHub.disconnectUser(targetId, 'Account deleted by administration');
  res.json({ ok: true, deletedUsername: target.username });
});

router.patch('/moderation/reports/:id', requireAuth, requireModPermission('can_review_reports'), (req: AuthenticatedRequest, res) => {
  const reportId = Number(req.params.id);
  const { status, resolution_notes, assignToMe } = req.body || {};
  const existing = db.prepare(`SELECT * FROM reports WHERE id = ?`).get(reportId) as any;
  if (!existing) return res.status(404).json({ error: 'Report not found.' });

  const validStatus = ['pending', 'investigating', 'resolved', 'dismissed'];
  const nextStatus = validStatus.includes(status) ? status : existing.status;
  const assignedModId = assignToMe ? req.authUser!.id : existing.assigned_mod_id;

  db.prepare(`
    UPDATE reports SET status = ?, resolution_notes = ?, assigned_mod_id = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nextStatus,
    typeof resolution_notes === 'string' ? resolution_notes.slice(0, 1000) : existing.resolution_notes,
    assignedModId,
    reportId
  );

  logModAction({
    moderatorId: req.authUser!.id,
    targetUserId: existing.target_user_id,
    action: `report_${nextStatus}`,
    reason: resolution_notes || `Updated report #${reportId}`,
    reportId,
  });

  res.json({ ok: true });
});

function guardEnforcementTarget(actorId: number, targetId: number): { ok: boolean; error?: string } {
  if (actorId === targetId) return { ok: false, error: 'You cannot take enforcement actions against yourself.' };
  const target = db.prepare(`SELECT role FROM users WHERE id = ?`).get(targetId) as { role: string } | undefined;
  if (!target) return { ok: false, error: 'Target user not found.' };
  if (target.role === 'owner') return { ok: false, error: 'Platform Owner accounts are protected from moderation actions.' };
  return { ok: true };
}

router.post('/moderation/enforce', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!;
  const { userId, type, reason, durationMinutes, reportId } = req.body || {};
  const targetId = Number(userId);
  if (!Number.isFinite(targetId)) return res.status(400).json({ error: 'Valid userId required.' });
  if (typeof reason !== 'string' || reason.trim().length < 3) {
    return res.status(400).json({ error: 'A clear reason (min 3 chars) is required.' });
  }

  const guard = guardEnforcementTarget(me.id, targetId);
  if (!guard.ok) return res.status(403).json({ error: guard.error });

  const permMap: Record<string, any> = {
    warning: 'can_issue_warnings',
    timeout: 'can_timeout_users',
    ban: 'can_ban_users',
    suspension: 'can_suspend_accounts',
  };
  const requiredPerm = permMap[type];
  if (!requiredPerm) return res.status(400).json({ error: 'Invalid enforcement type.' });
  if (!hasModPermission(me, requiredPerm)) {
    return res.status(403).json({ error: `Missing permission: ${requiredPerm.replace(/_/g, ' ')}.` });
  }

  const mins = durationMinutes ? Math.max(1, Number(durationMinutes)) : null;
  const expiresAt = mins ? new Date(Date.now() + mins * 60 * 1000).toISOString() : null;
  const durationLabel = mins ? (mins >= 1440 ? `${Math.round(mins / 1440)}d` : `${mins}m`) : (type === 'warning' ? 'Permanent record' : 'Indefinite');

  const enforcementId = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO enforcements (user_id, moderator_id, type, reason, duration_minutes, expires_at, is_active, report_id)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(targetId, me.id, type, reason.trim().slice(0, 500), mins, expiresAt, reportId ? Number(reportId) : null);

    if (type === 'timeout') {
      db.prepare(`UPDATE users SET account_status = 'timed_out', timeout_until = ? WHERE id = ?`).run(expiresAt, targetId);
    } else if (type === 'suspension') {
      db.prepare(`UPDATE users SET account_status = 'suspended', suspension_until = ? WHERE id = ?`).run(expiresAt, targetId);
    } else if (type === 'ban') {
      db.prepare(`UPDATE users SET account_status = 'banned', ban_until = ?, ban_reason = ? WHERE id = ?`).run(expiresAt, reason.trim().slice(0, 500), targetId);
    }

    logModAction({
      moderatorId: me.id,
      targetUserId: targetId,
      action: `issue_${type}`,
      reason: reason.trim(),
      durationLabel,
      reportId: reportId ? Number(reportId) : null,
    });

    db.prepare(`
      INSERT INTO notifications (user_id, type, title, body, link_target)
      VALUES (?, 'moderation', ?, ?, 'appeals')
    `).run(targetId, `Account ${type} notice`, `Reason: ${reason.trim().slice(0, 140)} (${durationLabel})`);

    return info.lastInsertRowid as number;
  })();

  realtimeHub.sendToUser(targetId, 'enforcement:updated', { type, reason, expiresAt });
  realtimeHub.sendToUser(targetId, 'notification:new', { type: 'moderation' });
  res.status(201).json({ enforcementId });
});

router.post('/moderation/revoke', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
  const me = req.authUser!;
  const { userId, type, reason } = req.body || {};
  const targetId = Number(userId);
  if (!Number.isFinite(targetId) || !['ban', 'suspension', 'timeout'].includes(type)) {
    return res.status(400).json({ error: 'Valid userId and type (ban, suspension, timeout) required.' });
  }
  if (type === 'ban' && !hasModPermission(me, 'can_unban_users')) {
    return res.status(403).json({ error: 'Missing permission: can unban users.' });
  }
  if (type === 'suspension' && !hasModPermission(me, 'can_unsuspend_accounts')) {
    return res.status(403).json({ error: 'Missing permission: can unsuspend accounts.' });
  }
  if (type === 'timeout' && !hasModPermission(me, 'can_timeout_users')) {
    return res.status(403).json({ error: 'Missing permission: can timeout users.' });
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE enforcements SET is_active = 0, revoked_by = ?, revoked_at = datetime('now')
      WHERE user_id = ? AND type = ? AND is_active = 1
    `).run(me.id, targetId, type);

    db.prepare(`
      UPDATE users SET account_status = 'active', timeout_until = NULL, suspension_until = NULL, ban_until = NULL, ban_reason = NULL
      WHERE id = ?
    `).run(targetId);

    logModAction({
      moderatorId: me.id,
      targetUserId: targetId,
      action: `revoke_${type}`,
      reason: typeof reason === 'string' && reason.trim() ? reason.trim() : `Revoked ${type}`,
    });
  })();

  realtimeHub.sendToUser(targetId, 'enforcement:updated', { type: 'revoked' });
  res.json({ ok: true });
});

// Appeals queue
router.get('/moderation/appeals', requireAuth, requireModPermission('can_review_reports'), (_req, res) => {
  const appeals = db.prepare(`
    SELECT a.*, u.username, e.type as enforcement_type, e.reason as enforcement_reason
    FROM appeals a
    JOIN users u ON u.id = a.user_id
    JOIN enforcements e ON e.id = a.enforcement_id
    ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, a.id DESC
    LIMIT 100
  `).all();
  res.json({ appeals });
});

router.patch('/moderation/appeals/:id', requireAuth, requireModPermission('can_review_reports'), (req: AuthenticatedRequest, res) => {
  const appealId = Number(req.params.id);
  const { status, reviewer_notes } = req.body || {};
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be approved or rejected.' });
  }
  const appeal = db.prepare(`
    SELECT a.*, e.type as enforcement_type FROM appeals a
    JOIN enforcements e ON e.id = a.enforcement_id
    WHERE a.id = ?
  `).get(appealId) as any;
  if (!appeal) return res.status(404).json({ error: 'Appeal not found.' });

  const me = req.authUser!;
  if (status === 'approved') {
    if (appeal.enforcement_type === 'ban' && !hasModPermission(me, 'can_unban_users')) {
      return res.status(403).json({ error: 'You need Unban Users permission to approve a ban appeal.' });
    }
    if (appeal.enforcement_type === 'suspension' && !hasModPermission(me, 'can_unsuspend_accounts')) {
      return res.status(403).json({ error: 'You need Unsuspend Accounts permission to approve a suspension appeal.' });
    }
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE appeals SET status = ?, reviewed_by = ?, reviewer_notes = ?, reviewed_at = datetime('now')
      WHERE id = ?
    `).run(status, me.id, typeof reviewer_notes === 'string' ? reviewer_notes.slice(0, 500) : '', appealId);

    if (status === 'approved') {
      db.prepare(`UPDATE enforcements SET is_active = 0, revoked_by = ?, revoked_at = datetime('now') WHERE id = ?`).run(me.id, appeal.enforcement_id);
      db.prepare(`UPDATE users SET account_status = 'active', timeout_until = NULL, suspension_until = NULL, ban_until = NULL, ban_reason = NULL WHERE id = ?`).run(appeal.user_id);
    }

    logModAction({
      moderatorId: me.id,
      targetUserId: appeal.user_id,
      action: `appeal_${status}`,
      reason: reviewer_notes || `Appeal #${appealId} ${status}`,
    });

    db.prepare(`
      INSERT INTO notifications (user_id, type, title, body, link_target)
      VALUES (?, 'appeal', ?, ?, 'appeals')
    `).run(appeal.user_id, `Appeal ${status}`, reviewer_notes || `Your ${appeal.enforcement_type} appeal has been ${status}.`);
  })();

  realtimeHub.sendToUser(appeal.user_id, 'enforcement:updated', { type: `appeal_${status}` });
  realtimeHub.sendToUser(appeal.user_id, 'notification:new', { type: 'appeal' });
  res.json({ ok: true });
});

// Immutable Moderation Logs (Append-only; no DELETE/PATCH routes exist)
router.get('/moderation/logs', requireAuth, requireModPermission('can_view_moderation_logs'), (_req, res) => {
  const logs = db.prepare(`
    SELECT ml.*, m.username as moderator_username, t.username as target_username
    FROM moderation_logs ml
    JOIN users m ON m.id = ml.moderator_id
    LEFT JOIN users t ON t.id = ml.target_user_id
    ORDER BY ml.id DESC LIMIT 150
  `).all();
  res.json({ logs });
});

// Approved moderators can award/remove NON-PROTECTED badges (never to themselves, never protected badges)
router.post('/moderation/badges/assign', requireAuth, requireModPermission('can_add_badges'), (req: AuthenticatedRequest, res) => {
  const me = req.authUser!;
  const { userId, badgeId, note } = req.body || {};
  const targetId = Number(userId);
  const bId = Number(badgeId);
  const badge = db.prepare(`SELECT * FROM badges WHERE id = ?`).get(bId) as any;
  if (!badge) return res.status(404).json({ error: 'Badge not found.' });

  if (me.role !== 'owner') {
    if (badge.is_protected === 1) {
      return res.status(403).json({ error: 'Protected badges can only be assigned by the Platform Owner.' });
    }
    if (targetId === me.id) {
      return res.status(403).json({ error: 'Moderators cannot award badges to themselves.' });
    }
  }

  db.prepare(`INSERT OR IGNORE INTO user_badges (user_id, badge_id, awarded_by, note) VALUES (?, ?, ?, ?)`).run(
    targetId, bId, me.id, typeof note === 'string' ? note.slice(0, 140) : null
  );
  logModAction({
    moderatorId: me.id,
    targetUserId: targetId,
    action: 'assign_badge',
    reason: `Awarded badge "${badge.name}"`,
  });
  realtimeHub.broadcastUserProfileUpdate(targetId);
  res.json({ ok: true });
});

router.post('/moderation/badges/remove', requireAuth, requireModPermission('can_remove_badges'), (req: AuthenticatedRequest, res) => {
  const me = req.authUser!;
  const { userId, badgeId } = req.body || {};
  const targetId = Number(userId);
  const bId = Number(badgeId);
  const badge = db.prepare(`SELECT * FROM badges WHERE id = ?`).get(bId) as any;
  if (!badge) return res.status(404).json({ error: 'Badge not found.' });

  if (me.role !== 'owner' && badge.is_protected === 1) {
    return res.status(403).json({ error: 'Protected badges can only be removed by the Platform Owner.' });
  }

  db.prepare(`DELETE FROM user_badges WHERE user_id = ? AND badge_id = ?`).run(targetId, bId);
  logModAction({
    moderatorId: me.id,
    targetUserId: targetId,
    action: 'remove_badge',
    reason: `Removed badge "${badge.name}"`,
  });
  realtimeHub.broadcastUserProfileUpdate(targetId);
  res.json({ ok: true });
});

export default router;
