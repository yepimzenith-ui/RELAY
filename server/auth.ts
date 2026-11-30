import crypto from 'crypto';
import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import type { AuthUser, Badge, ModeratorPermissions, ModPermissionKey, PublicUser, UserProfile } from '../src/types.ts';

export const MOD_PERMISSION_KEYS: ModPermissionKey[] = [
  'can_ban_users',
  'can_unban_users',
  'can_suspend_accounts',
  'can_unsuspend_accounts',
  'can_timeout_users',
  'can_delete_messages',
  'can_review_reports',
  'can_add_badges',
  'can_remove_badges',
  'can_manage_communities',
  'can_view_moderation_logs',
  'can_manage_moderators',
  'can_edit_platform_settings',
  'can_issue_warnings',
];

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

// Native RFC 6238 TOTP (30-second interval, 6 digits, SHA-1) using built-in Node crypto
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secret: string, counterOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 30000) + counterOffset;
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, '0');
}

export function verifyTotpCode(secret: string, inputCode: string): boolean {
  const clean = inputCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    if (generateTotpCode(secret, offset) === clean) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(username: string, secret: string): string {
  const issuer = encodeURIComponent('RELAY');
  const label = encodeURIComponent(`RELAY:${username}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function summarizeUserAgent(ua?: string | null): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : /curl|node|fetch/i.test(ua)
            ? 'API Client'
            : 'Browser';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS|Macintosh/i.test(ua)
      ? 'macOS'
      : /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad/i.test(ua)
          ? 'iOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  return `${browser} on ${os}`;
}

export function recordSecurityEvent(userId: number, eventType: string, req?: Request, details?: string) {
  try {
    db.prepare(`
      INSERT INTO security_events (user_id, event_type, ip_address, user_agent, details)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      userId,
      eventType,
      req?.ip || null,
      (req?.headers['user-agent'] || '').slice(0, 200) || null,
      details || null
    );
  } catch {}
}

export function isValidSafeUrl(url: string | undefined | null): boolean {
  if (!url || url === '') return true;
  if (url.includes('..')) return false;
  if (url.startsWith('/api/uploads/') || url.startsWith('/uploads/') || url.startsWith('/src/assets/')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateUploadedImageMagicBytes(filePath: string, ext: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return false;

    if (ext === '.png') {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (ext === '.gif') {
      const sig = buf.subarray(0, 6).toString('ascii');
      return sig === 'GIF87a' || sig === 'GIF89a';
    }
    if (ext === '.webp') {
      return (
        bytesRead >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (ext === '.avif') {
      return bytesRead >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
    }
    return true;
  } catch {
    return false;
  }
}

// Simple sliding-window rate limiter in memory
const rateBuckets = new Map<string, number[]>();
export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

export function reconcileExpiredEnforcements(userId: number) {
  const row = db.prepare(`
    SELECT id, account_status, timeout_until, suspension_until, ban_until
    FROM users WHERE id = ?
  `).get(userId) as {
    id: number;
    account_status: string;
    timeout_until: string | null;
    suspension_until: string | null;
    ban_until: string | null;
  } | undefined;
  if (!row) return;

  const now = Date.now();
  let updated = false;

  if (row.account_status === 'timed_out' && row.timeout_until && new Date(row.timeout_until).getTime() <= now) {
    db.prepare(`UPDATE users SET account_status = 'active', timeout_until = NULL WHERE id = ?`).run(userId);
    db.prepare(`UPDATE enforcements SET is_active = 0 WHERE user_id = ? AND type = 'timeout' AND is_active = 1`).run(userId);
    updated = true;
  }
  if (row.account_status === 'suspended' && row.suspension_until && new Date(row.suspension_until).getTime() <= now) {
    db.prepare(`UPDATE users SET account_status = 'active', suspension_until = NULL WHERE id = ?`).run(userId);
    db.prepare(`UPDATE enforcements SET is_active = 0 WHERE user_id = ? AND type = 'suspension' AND is_active = 1`).run(userId);
    updated = true;
  }
  if (row.account_status === 'banned' && row.ban_until && new Date(row.ban_until).getTime() <= now) {
    db.prepare(`UPDATE users SET account_status = 'active', ban_until = NULL, ban_reason = NULL WHERE id = ?`).run(userId);
    db.prepare(`UPDATE enforcements SET is_active = 0 WHERE user_id = ? AND type = 'ban' AND is_active = 1`).run(userId);
    updated = true;
  }
  return updated;
}

export function hydratePublicUser(userId: number, onlineSet?: Set<number>): PublicUser | null {
  reconcileExpiredEnforcements(userId);
  const u = db.prepare(`
    SELECT id, username, role, email_verified, timezone, locale, status_presence,
           account_status, timeout_until, suspension_until, ban_until, ban_reason,
           last_active_at, created_at
    FROM users WHERE id = ?
  `).get(userId) as Omit<PublicUser, 'profile' | 'badges' | 'permissions'> | undefined;
  if (!u) return null;

  const rawProfile = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as Record<string, any>;
  let parsedThemeConfig = {};
  try {
    if (rawProfile?.theme_config_json) {
      parsedThemeConfig = JSON.parse(rawProfile.theme_config_json);
    }
  } catch {}

  let customStatus = rawProfile?.custom_status || '';
  let statusExpiresAt = rawProfile?.status_expires_at || null;
  if (statusExpiresAt && new Date(statusExpiresAt).getTime() <= Date.now()) {
    customStatus = '';
    statusExpiresAt = null;
    db.prepare(`UPDATE profiles SET custom_status = '', status_expires_at = NULL WHERE user_id = ?`).run(userId);
  }

  const rawThemeConfig = parsedThemeConfig as Record<string, any>;
  const { viewerOverrides: _vo, blockSettings: _bs, blockButton: _bb, ...publicThemeConfig } = rawThemeConfig || {};

  const profile: UserProfile = {
    ...(rawProfile as UserProfile),
    privacy_profile_view: (rawProfile?.privacy_profile_view || 'everyone') as UserProfile['privacy_profile_view'],
    profile_card_visibility: (rawProfile?.profile_card_visibility || 'full') as UserProfile['profile_card_visibility'],
    custom_status: customStatus,
    status_expires_at: statusExpiresAt,
    theme_config: publicThemeConfig,
  };

  const badges = db.prepare(`
    SELECT b.id, b.slug, b.name, b.description, b.icon_key, b.color, b.is_protected, b.community_id, b.created_at,
           ub.awarded_at, ub.note
    FROM user_badges ub
    JOIN badges b ON b.id = ub.badge_id
    WHERE ub.user_id = ?
    ORDER BY b.is_protected DESC, ub.awarded_at ASC
  `).all(userId) as Badge[];

  let permissions: ModeratorPermissions | null = null;
  if (u.role === 'moderator') {
    permissions = (db.prepare(`SELECT * FROM moderator_permissions WHERE user_id = ?`).get(userId) as ModeratorPermissions) || null;
  }

  return {
    ...u,
    is_online: onlineSet ? onlineSet.has(u.id) : false,
    profile,
    badges,
    permissions,
  };
}

export function hydrateAuthUser(userId: number, onlineSet?: Set<number>): AuthUser | null {
  const pub = hydratePublicUser(userId, onlineSet);
  if (!pub) return null;
  const emailRow = db.prepare(`SELECT email, mfa_enabled FROM users WHERE id = ?`).get(userId) as
    | { email: string; mfa_enabled: number }
    | undefined;
  const rawProfile = db.prepare(`SELECT theme_config_json FROM profiles WHERE user_id = ?`).get(userId) as
    | { theme_config_json?: string }
    | undefined;
  let fullThemeConfig = pub.profile.theme_config || {};
  try {
    if (rawProfile?.theme_config_json) {
      fullThemeConfig = JSON.parse(rawProfile.theme_config_json);
    }
  } catch {}
  return {
    ...pub,
    profile: {
      ...pub.profile,
      theme_config: fullThemeConfig,
    },
    email: emailRow?.email || '',
    mfa_enabled: emailRow?.mfa_enabled === 1,
  };
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  sessionTokenHash?: string;
}

export function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.split(';').map((c) => c.trim()).find((c) => c.startsWith('relay_session='));
  return match ? decodeURIComponent(match.slice('relay_session='.length)) : null;
}

export function extractBearerOrCookie(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return parseCookieToken(req.headers.cookie);
}

export function getUserIdFromToken(token: string | null): { userId: number; tokenHash: string } | null {
  if (!token) return null;
  const tokenHash = sha256(token);
  const sess = db.prepare(`SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`).get(tokenHash) as
    | { user_id: number; expires_at: string }
    | undefined;
  if (!sess) return null;
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return { userId: sess.user_id, tokenHash };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerOrCookie(req);
  const info = getUserIdFromToken(token);
  if (!info) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  // CSRF check when using cookie auth on state-changing routes
  if (!req.headers.authorization && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (req.headers['x-requested-with'] !== 'RelayClient') {
      return res.status(403).json({ error: 'Missing required client request header.' });
    }
  }
  const user = hydrateAuthUser(info.userId);
  if (!user) {
    return res.status(401).json({ error: 'Account not found.' });
  }
  db.prepare(`UPDATE users SET last_active_at = datetime('now') WHERE id = ?`).run(user.id);
  db.prepare(`UPDATE sessions SET last_used_at = datetime('now') WHERE token_hash = ?`).run(info.tokenHash);
  req.authUser = user;
  req.sessionTokenHash = info.tokenHash;
  next();
}

export function requireActiveAccount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const u = req.authUser;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });
  if (u.account_status === 'banned' || u.account_status === 'suspended') {
    return res.status(403).json({
      error: `Account is currently ${u.account_status}. You may still submit an appeal.`,
      account_status: u.account_status,
    });
  }
  next();
}

export function requireNotTimedOut(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const u = req.authUser;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });
  if (u.account_status === 'banned' || u.account_status === 'suspended' || u.account_status === 'timed_out') {
    return res.status(403).json({
      error: `Your account is currently ${u.account_status}${u.timeout_until ? ` until ${u.timeout_until}` : ''}.`,
      account_status: u.account_status,
    });
  }
  next();
}

export function requireStaff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const u = req.authUser;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });
  if (u.role === 'owner') return next();
  if (u.role === 'moderator') {
    if (u.permissions?.is_disabled === 1) {
      return res.status(403).json({ error: 'Your moderator access is currently disabled by the Platform Owner.' });
    }
    return next();
  }
  return res.status(403).json({ error: 'Staff authorisation required.' });
}

export function hasModPermission(user: AuthUser, perm: ModPermissionKey): boolean {
  if (user.role === 'owner') return true;
  if (user.role !== 'moderator') return false;
  if (!user.permissions || user.permissions.is_disabled === 1) return false;
  return user.permissions[perm] === 1;
}

export function requireModPermission(perm: ModPermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const u = req.authUser;
    if (!u) return res.status(401).json({ error: 'Authentication required.' });
    if (!hasModPermission(u, perm)) {
      return res.status(403).json({ error: `Missing required permission: ${perm.replace(/_/g, ' ')}` });
    }
    next();
  };
}

export function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const u = req.authUser;
  if (!u || u.role !== 'owner') {
    return res.status(403).json({ error: 'Platform Owner authorisation required.' });
  }
  next();
}

export function setSessionCookie(req: Request, res: Response, token: string, maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  if (isHttps) {
    res.cookie('relay_session', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: maxAgeMs,
      path: '/',
    });
  } else {
    res.cookie('relay_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: maxAgeMs,
      path: '/',
    });
  }
}

export function logModAction(params: {
  moderatorId: number;
  targetUserId?: number | null;
  action: string;
  reason?: string | null;
  durationLabel?: string | null;
  reportId?: number | null;
  metadata?: Record<string, unknown>;
}) {
  db.prepare(`
    INSERT INTO moderation_logs (moderator_id, target_user_id, action, reason, duration_label, report_id, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.moderatorId,
    params.targetUserId ?? null,
    params.action,
    params.reason ?? null,
    params.durationLabel ?? null,
    params.reportId ?? null,
    params.metadata ? JSON.stringify(params.metadata) : null
  );
}
