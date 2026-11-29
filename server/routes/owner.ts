import { Router } from 'express';
import { db } from '../db.ts';
import {
  AuthenticatedRequest,
  generateToken,
  hydratePublicUser,
  logModAction,
  MOD_PERMISSION_KEYS,
  requireAuth,
  requireOwner,
  sha256,
} from '../auth.ts';
import { getEmailProviderStatus, sendTestEmail } from '../mailer.ts';
import { realtimeHub } from '../ws.ts';

const router = Router();

// Strictly Owner-Only Staff & Moderator Management
router.get('/owner/overview', requireAuth, requireOwner, (_req, res) => {
  const online = realtimeHub.getOnlineUserIds();
  const allUsers = (db.prepare(`SELECT id FROM users ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, id ASC`).all() as { id: number }[])
    .map((r) => hydratePublicUser(r.id, online))
    .filter(Boolean);

  const badges = db.prepare(`SELECT * FROM badges ORDER BY is_protected DESC, id ASC`).all();
  const communities = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id) as member_count
    FROM communities c ORDER BY c.id ASC
  `).all();
  const settingsRows = db.prepare(`SELECT key, value FROM platform_settings`).all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of settingsRows) settings[r.key] = r.value;

  const logs = db.prepare(`
    SELECT ml.*, m.username as moderator_username, t.username as target_username
    FROM moderation_logs ml
    JOIN users m ON m.id = ml.moderator_id
    LEFT JOIN users t ON t.id = ml.target_user_id
    ORDER BY ml.id DESC LIMIT 100
  `).all();

  const recoveryRequests = db.prepare(`
    SELECT * FROM account_recovery_requests ORDER BY status = 'pending' DESC, id DESC LIMIT 50
  `).all();

  res.json({
    users: allUsers,
    badges,
    communities,
    settings,
    logs,
    recoveryRequests,
    emailStatus: getEmailProviderStatus(),
  });
});

// Promote a user to Moderator or Demote back to normal user
router.post('/owner/staff/:userId/role', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.userId);
  const { role } = req.body || {};
  if (!['user', 'moderator'].includes(role)) {
    return res.status(400).json({ error: 'Role must be user or moderator.' });
  }
  const target = db.prepare(`SELECT id, role, username FROM users WHERE id = ?`).get(targetId) as { id: number; role: string; username: string } | undefined;
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.role === 'owner') return res.status(400).json({ error: 'Cannot change the Platform Owner role.' });

  const modBadge = db.prepare(`SELECT id FROM badges WHERE slug = 'moderator'`).get() as { id: number } | undefined;

  db.transaction(() => {
    db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(role, targetId);
    if (role === 'moderator') {
      db.prepare(`
        INSERT OR IGNORE INTO moderator_permissions (user_id, updated_by)
        VALUES (?, ?)
      `).run(targetId, req.authUser!.id);
      if (modBadge) {
        db.prepare(`INSERT OR IGNORE INTO user_badges (user_id, badge_id, awarded_by, note) VALUES (?, ?, ?, ?)`).run(
          targetId, modBadge.id, req.authUser!.id, 'Appointed Moderator by Platform Owner'
        );
      }
    } else {
      db.prepare(`DELETE FROM moderator_permissions WHERE user_id = ?`).run(targetId);
      if (modBadge) {
        db.prepare(`DELETE FROM user_badges WHERE user_id = ? AND badge_id = ?`).run(targetId, modBadge.id);
      }
    }

    logModAction({
      moderatorId: req.authUser!.id,
      targetUserId: targetId,
      action: role === 'moderator' ? 'promote_moderator' : 'demote_moderator',
      reason: `Platform Owner set account role to ${role}`,
    });
  })();

  realtimeHub.sendToUser(targetId, 'enforcement:updated', { type: 'role_changed', role });
  realtimeHub.broadcastUserProfileUpdate(targetId);
  res.json({ user: hydratePublicUser(targetId, realtimeHub.getOnlineUserIds()) });
});

// Granular 14-permission matrix + level + disable/enable toggle
router.patch('/owner/staff/:userId/permissions', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.userId);
  const target = db.prepare(`SELECT id, role FROM users WHERE id = ?`).get(targetId) as { id: number; role: string } | undefined;
  if (!target || target.role !== 'moderator') {
    return res.status(400).json({ error: 'Target account must be a Moderator.' });
  }

  db.prepare(`INSERT OR IGNORE INTO moderator_permissions (user_id, updated_by) VALUES (?, ?)`).run(targetId, req.authUser!.id);
  const existing = db.prepare(`SELECT * FROM moderator_permissions WHERE user_id = ?`).get(targetId) as Record<string, any>;

  const updates: Record<string, number> = {};
  for (const k of MOD_PERMISSION_KEYS) {
    if (req.body[k] !== undefined) {
      updates[k] = req.body[k] ? 1 : 0;
    } else {
      updates[k] = existing[k];
    }
  }
  const isDisabled = req.body.is_disabled !== undefined ? (req.body.is_disabled ? 1 : 0) : existing.is_disabled;
  const modLevel = [1, 2, 3].includes(Number(req.body.moderation_level)) ? Number(req.body.moderation_level) : existing.moderation_level;

  db.prepare(`
    UPDATE moderator_permissions SET
      is_disabled = ?,
      moderation_level = ?,
      can_ban_users = ?,
      can_unban_users = ?,
      can_suspend_accounts = ?,
      can_unsuspend_accounts = ?,
      can_timeout_users = ?,
      can_delete_messages = ?,
      can_review_reports = ?,
      can_add_badges = ?,
      can_remove_badges = ?,
      can_manage_communities = ?,
      can_view_moderation_logs = ?,
      can_manage_moderators = ?,
      can_edit_platform_settings = ?,
      can_issue_warnings = ?,
      updated_by = ?,
      updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    isDisabled,
    modLevel,
    updates.can_ban_users,
    updates.can_unban_users,
    updates.can_suspend_accounts,
    updates.can_unsuspend_accounts,
    updates.can_timeout_users,
    updates.can_delete_messages,
    updates.can_review_reports,
    updates.can_add_badges,
    updates.can_remove_badges,
    updates.can_manage_communities,
    updates.can_view_moderation_logs,
    updates.can_manage_moderators,
    updates.can_edit_platform_settings,
    updates.can_issue_warnings,
    req.authUser!.id,
    targetId
  );

  logModAction({
    moderatorId: req.authUser!.id,
    targetUserId: targetId,
    action: 'update_moderator_permissions',
    reason: `Updated permissions (Level ${modLevel}, disabled=${isDisabled === 1})`,
    metadata: updates,
  });

  realtimeHub.sendToUser(targetId, 'enforcement:updated', { type: 'permissions_updated' });
  res.json({ user: hydratePublicUser(targetId, realtimeHub.getOnlineUserIds()) });
});

// Official Badge Management (Owner only)
router.post('/owner/badges', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const { name, description, icon_key, color, is_protected } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'Badge name and description required.' });
  }
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
  const cleanColor = typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3B82F6';
  const info = db.prepare(`
    INSERT INTO badges (slug, name, description, icon_key, color, is_protected, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    `${slug}-${Date.now().toString(36).slice(-3)}`,
    name.trim().slice(0, 32),
    description.trim().slice(0, 180),
    typeof icon_key === 'string' ? icon_key.slice(0, 24) : 'award',
    cleanColor,
    is_protected ? 1 : 0,
    req.authUser!.id
  );
  res.status(201).json({ badge: db.prepare(`SELECT * FROM badges WHERE id = ?`).get(info.lastInsertRowid) });
});

router.patch('/owner/badges/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const bId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM badges WHERE id = ?`).get(bId) as any;
  if (!existing) return res.status(404).json({ error: 'Badge not found.' });
  const { name, description, color, is_protected } = req.body || {};
  db.prepare(`
    UPDATE badges SET name = ?, description = ?, color = ?, is_protected = ? WHERE id = ?
  `).run(
    typeof name === 'string' && name.trim() ? name.trim().slice(0, 32) : existing.name,
    typeof description === 'string' && description.trim() ? description.trim().slice(0, 180) : existing.description,
    typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : existing.color,
    is_protected !== undefined ? (is_protected ? 1 : 0) : existing.is_protected,
    bId
  );
  res.json({ badge: db.prepare(`SELECT * FROM badges WHERE id = ?`).get(bId) });
});

// Global Platform Settings & Global Broadcast Announcement
router.patch('/owner/settings', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const allowedKeys = [
    'platform_name',
    'global_announcement',
    'allow_registration',
    'require_email_verification',
    'max_upload_mb',
    'rate_limit_msgs_per_min',
  ];
  const stmt = db.prepare(`
    INSERT INTO platform_settings (key, value, updated_by, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `);

  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      stmt.run(key, String(req.body[key]).slice(0, 500), req.authUser!.id);
    }
  }

  logModAction({
    moderatorId: req.authUser!.id,
    action: 'update_platform_settings',
    reason: 'Platform Owner updated global platform configuration',
    metadata: req.body,
  });

  if (req.body.global_announcement !== undefined) {
    realtimeHub.broadcastAll('platform:announcement', { announcement: String(req.body.global_announcement).slice(0, 500) });
  }

  const rows = db.prepare(`SELECT key, value FROM platform_settings`).all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

router.delete('/owner/communities/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const comm = db.prepare(`SELECT name FROM communities WHERE id = ?`).get(cid) as { name: string } | undefined;
  if (!comm) return res.status(404).json({ error: 'Community not found.' });
  db.prepare(`DELETE FROM communities WHERE id = ?`).run(cid);
  logModAction({
    moderatorId: req.authUser!.id,
    action: 'delete_community',
    reason: `Removed community "${comm.name}"`,
  });
  res.json({ ok: true });
});

router.post('/owner/recovery-requests/:id/resolve', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const reqId = Number(req.params.id);
  const { action } = req.body || {};
  const rec = db.prepare(`SELECT * FROM account_recovery_requests WHERE id = ?`).get(reqId) as any;
  if (!rec) return res.status(404).json({ error: 'Recovery request not found.' });

  if (action === 'dismiss') {
    db.prepare(`UPDATE account_recovery_requests SET status = 'dismissed', resolved_by = ?, resolved_at = datetime('now') WHERE id = ?`).run(req.authUser!.id, reqId);
    return res.json({ ok: true });
  }

  const user = db.prepare(`SELECT id, username FROM users WHERE username = ? OR email = ?`).get(rec.identifier, rec.identifier.toLowerCase()) as
    | { id: number; username: string }
    | undefined;
  let resetLink: string | null = null;
  if (user) {
    const rawToken = generateToken(24);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(user.id, sha256(rawToken), expiresAt);
    resetLink = `/reset-password?token=${rawToken}`;
  }

  db.prepare(`UPDATE account_recovery_requests SET status = 'resolved', resolved_by = ?, resolved_at = datetime('now') WHERE id = ?`).run(req.authUser!.id, reqId);
  logModAction({
    moderatorId: req.authUser!.id,
    targetUserId: user?.id ?? null,
    action: 'resolve_recovery_request',
    reason: `Resolved account recovery request #${reqId} for ${rec.identifier}`,
  });
  res.json({ ok: true, resetLink });
});

router.post('/owner/test-email', requireAuth, requireOwner, async (req: AuthenticatedRequest, res) => {
  const targetEmail = typeof req.body?.to === 'string' && req.body.to.trim()
    ? req.body.to.trim().toLowerCase()
    : req.authUser!.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    return res.status(400).json({ error: 'Valid recipient email address is required.' });
  }
  const status = getEmailProviderStatus();
  if (!status.configured) {
    return res.status(400).json({
      error: 'No external email provider configured. Set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in environment secrets.',
      emailStatus: status,
    });
  }
  const result = await sendTestEmail(targetEmail);
  if (!result.deliveredExternally) {
    return res.status(502).json({
      error: result.error || 'Email provider failed to deliver the test email.',
      provider: result.provider,
    });
  }
  res.json({ ok: true, provider: result.provider, to: targetEmail });
});

router.post('/owner/users/:userId/verify-email', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.userId);
  if (!Number.isFinite(targetId)) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }
  const target = db.prepare(`SELECT id, username, email, email_verified FROM users WHERE id = ?`).get(targetId) as
    | { id: number; username: string; email: string; email_verified: number }
    | undefined;
  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }
  db.transaction(() => {
    db.prepare(`UPDATE users SET email_verified = 1, email_verify_token = NULL WHERE id = ?`).run(targetId);
    db.prepare(`UPDATE email_verification_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`).run(targetId);
    logModAction({
      moderatorId: req.authUser!.id,
      targetUserId: targetId,
      action: 'owner_verify_email',
      reason: `Platform Owner manually marked @${target.username} (${target.email}) as email-verified`,
    });
  })();
  realtimeHub.sendToUser(targetId, 'enforcement:updated', { type: 'email_verified' });
  res.json({ ok: true, user: hydratePublicUser(targetId, realtimeHub.getOnlineUserIds()) });
});

export default router;
