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

router.get('/moderation/reports', requireAuth, requireModPermission('can_review_reports'), (_req, res) => {
  const reports = db.prepare(`
    SELECT r.*,
           rep.username as reporter_username,
           tgt.username as target_username,
           modu.username as assigned_mod_username,
           msg.content as message_excerpt
    FROM reports r
    JOIN users rep ON rep.id = r.reporter_id
    LEFT JOIN users tgt ON tgt.id = r.target_user_id
    LEFT JOIN users modu ON modu.id = r.assigned_mod_id
    LEFT JOIN messages msg ON msg.id = r.target_message_id
    ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END, r.id DESC
    LIMIT 100
  `).all();
  res.json({ reports });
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
  res.json({ ok: true });
});

export default router;
