import { Router, Request } from 'express';
import { db } from '../db.ts';
import {
  AuthenticatedRequest,
  buildOtpAuthUri,
  checkRateLimit,
  generateBase32Secret,
  generateToken,
  hashPassword,
  hydrateAuthUser,
  isValidSafeUrl,
  recordSecurityEvent,
  requireAuth,
  setSessionCookie,
  sha256,
  summarizeUserAgent,
  verifyPassword,
  verifyTotpCode,
} from '../auth.ts';
import {
  getAppBaseUrl,
  getEmailProviderStatus,
  isEmailProviderConfigured,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from '../mailer.ts';
import { realtimeHub } from '../ws.ts';

const router = Router();

function getReqOrigin(req: Request): string {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

function createSessionForUser(userId: number, req: Request, rememberMe = true) {
  const token = generateToken(32);
  const tokenHash = sha256(token);
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 240) : null;
  const deviceLabel = summarizeUserAgent(ua);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip_address, device_label, last_used_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(tokenHash, userId, expiresAt, ua, req.ip || null, deviceLabel);
  return { token, ttlMs };
}

async function issueEmailVerification(userId: number, username: string, email: string, req: Request) {
  const rawToken = generateToken(24);
  const tokenHash = sha256(rawToken);
  const shortCode = generateToken(4).toUpperCase();
  const shortCodeHash = sha256(shortCode);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`UPDATE email_verification_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`).run(userId);
  db.prepare(`
    INSERT INTO email_verification_tokens (user_id, email, token_hash, short_code, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, email, tokenHash, shortCodeHash, expiresAt);
  db.prepare(`UPDATE users SET email_verify_token = NULL WHERE id = ?`).run(userId);

  const verifyUrl = `${getAppBaseUrl(getReqOrigin(req))}/verify-email?token=${rawToken}`;
  const delivery = await sendVerificationEmail({ to: email, username, verifyUrl, shortCode });

  return {
    deliveredExternally: delivery.deliveredExternally,
    deliveryProvider: delivery.provider,
    deliveryError: delivery.error,
  };
}

function autoJoinStarterCommunities(userId: number) {
  const starters = db.prepare(`SELECT id FROM communities WHERE invite_code IN ('relay-commons', 'design-systems')`).all() as { id: number }[];
  for (const c of starters) {
    db.prepare(`INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?)`).run(c.id, userId);
    const defaultRole = db.prepare(`SELECT id FROM community_roles WHERE community_id = ? AND is_default = 1 LIMIT 1`).get(c.id) as { id: number } | undefined;
    if (defaultRole) {
      db.prepare(`INSERT OR IGNORE INTO community_member_roles (community_id, user_id, role_id) VALUES (?, ?, ?)`).run(c.id, userId, defaultRole.id);
    }
  }
}

function awardDefaultRelayBoostBadge(userId: number) {
  const boostBadge = db.prepare(`SELECT id FROM badges WHERE slug = 'relay-boost'`).get() as { id: number } | undefined;
  if (boostBadge) {
    db.prepare(`INSERT OR IGNORE INTO user_badges (user_id, badge_id, note) VALUES (?, ?, ?)`).run(
      userId,
      boostBadge.id,
      'Free Relay Boost personalisation active'
    );
  }
}

function isEmailVerificationRequired(): boolean {
  const row = db
    .prepare(`SELECT value FROM platform_settings WHERE key = 'require_email_verification'`)
    .get() as { value: string } | undefined;
  return row?.value === 'true';
}

function normalizeLoginIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('@') && !trimmed.slice(1).includes('@')) {
    return trimmed.slice(1);
  }
  return trimmed;
}

router.get('/bootstrap-status', (_req, res) => {
  const ownerRow = db.prepare(`SELECT id FROM users WHERE role = 'owner' LIMIT 1`).get();
  const regRow = db.prepare(`SELECT value FROM platform_settings WHERE key = 'allow_registration'`).get() as { value: string } | undefined;
  const requiresOwnerPasscode = Boolean(process.env.RELAY_OWNER_PASSCODE && process.env.RELAY_OWNER_PASSCODE.trim().length > 0);
  res.json({
    hasOwner: Boolean(ownerRow),
    allowRegistration: regRow?.value !== 'false',
    requiresOwnerPasscode,
    emailProviderConfigured: isEmailProviderConfigured(),
    requireEmailVerification: isEmailVerificationRequired(),
  });
});

// Atomic first-run Platform Owner claim
router.post('/claim-owner', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`claim:${ip}`, 10, 60_000)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  }

  const { username, email, password, displayName, timezone, locale, ownerPasscode } = req.body || {};
  const expectedPasscode = process.env.RELAY_OWNER_PASSCODE?.trim();
  if (expectedPasscode && ownerPasscode !== expectedPasscode) {
    return res.status(403).json({ error: 'Invalid Platform Owner setup passcode.' });
  }

  if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,24}$/.test(username.trim())) {
    return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _, ., -).' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Valid email address required.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const cleanUsername = username.trim();
  const cleanEmail = email.trim().toLowerCase();
  const cleanDisplay = (typeof displayName === 'string' && displayName.trim()) ? displayName.trim().slice(0, 40) : cleanUsername;
  const tz = typeof timezone === 'string' && timezone.trim() ? timezone.trim() : 'UTC';
  const loc = typeof locale === 'string' && locale.trim() ? locale.trim() : 'en-US';
  const recoveryCode = `RLY-${generateToken(6).toUpperCase()}`;

  const tx = db.transaction(() => {
    const existingOwner = db.prepare(`SELECT id FROM users WHERE role = 'owner' LIMIT 1`).get();
    if (existingOwner) {
      throw new Error('OWNER_ALREADY_CLAIMED');
    }
    const duplicate = db.prepare(`SELECT id FROM users WHERE username = ? OR email = ?`).get(cleanUsername, cleanEmail);
    if (duplicate) {
      throw new Error('DUPLICATE_USER');
    }

    const passwordHash = hashPassword(password);
    const resInsert = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, email_verified, timezone, locale, recovery_code_hash)
      VALUES (?, ?, ?, 'owner', 1, ?, ?, ?)
    `).run(cleanUsername, cleanEmail, passwordHash, tz, loc, sha256(recoveryCode));

    const userId = resInsert.lastInsertRowid as number;
    db.prepare(`
      INSERT INTO profiles (user_id, display_name, bio, custom_status, onboarding_completed)
      VALUES (?, ?, ?, ?, 0)
    `).run(userId, cleanDisplay, 'Platform Founder & Architect on RELAY.', 'Online globally');

    db.prepare(`UPDATE communities SET owner_id = ? WHERE owner_id IS NULL`).run(userId);
    autoJoinStarterCommunities(userId);

    const officialSlugs = ['founder', 'administrator', 'verified', 'relay-boost'];
    for (const slug of officialSlugs) {
      const b = db.prepare(`SELECT id FROM badges WHERE slug = ?`).get(slug) as { id: number } | undefined;
      if (b) {
        db.prepare(`INSERT OR IGNORE INTO user_badges (user_id, badge_id, awarded_by, note) VALUES (?, ?, ?, ?)`).run(
          userId, b.id, userId, 'Platform Owner genesis badge'
        );
      }
    }
    return userId;
  });

  try {
    const userId = tx();
    const { token, ttlMs } = createSessionForUser(userId, req, true);
    setSessionCookie(req, res, token, ttlMs);
    recordSecurityEvent(userId, 'owner_claimed', req, 'Platform Owner account created');
    const user = hydrateAuthUser(userId, realtimeHub.getOnlineUserIds());
    res.status(201).json({ token, user, recoveryCode });
  } catch (err: any) {
    if (err.message === 'OWNER_ALREADY_CLAIMED') {
      return res.status(409).json({ error: 'Platform Owner has already been claimed.' });
    }
    if (err.message === 'DUPLICATE_USER') {
      return res.status(409).json({ error: 'Username or email is already in use.' });
    }
    res.status(500).json({ error: 'Failed to claim Platform Owner.' });
  }
});

router.post('/signup', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`signup:${ip}`, 15, 60_000)) {
    return res.status(429).json({ error: 'Too many signup attempts. Please wait a minute.' });
  }

  const regSetting = db.prepare(`SELECT value FROM platform_settings WHERE key = 'allow_registration'`).get() as { value: string } | undefined;
  if (regSetting?.value === 'false') {
    return res.status(403).json({ error: 'New account registration is currently disabled by the Platform Owner.' });
  }

  const { username, email, password, displayName, timezone, locale } = req.body || {};
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,24}$/.test(username.trim())) {
    return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _, ., -).' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Valid email address required.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const cleanUsername = username.trim();
  const cleanEmail = email.trim().toLowerCase();
  const dup = db.prepare(`SELECT id FROM users WHERE username = ? OR email = ?`).get(cleanUsername, cleanEmail);
  if (dup) {
    return res.status(409).json({ error: 'Username or email already exists.' });
  }

  const cleanDisplay = (typeof displayName === 'string' && displayName.trim()) ? displayName.trim().slice(0, 40) : cleanUsername;
  const tz = typeof timezone === 'string' && timezone.trim() ? timezone.trim() : 'UTC';
  const loc = typeof locale === 'string' && locale.trim() ? locale.trim() : 'en-US';
  const recoveryCode = `RLY-${generateToken(6).toUpperCase()}`;

  const tx = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, email_verified, timezone, locale, recovery_code_hash)
      VALUES (?, ?, ?, 'user', 0, ?, ?, ?)
    `).run(cleanUsername, cleanEmail, hashPassword(password), tz, loc, sha256(recoveryCode));

    const userId = info.lastInsertRowid as number;
    db.prepare(`
      INSERT INTO profiles (user_id, display_name, bio, custom_status, onboarding_completed, language)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(userId, cleanDisplay, '', 'New on RELAY', loc.split('-')[0] || 'en');

    autoJoinStarterCommunities(userId);
    awardDefaultRelayBoostBadge(userId);
    return userId;
  });

  const userId = tx();
  const requiresVerification = isEmailVerificationRequired();
  const ver =
    requiresVerification || isEmailProviderConfigured()
      ? await issueEmailVerification(userId, cleanUsername, cleanEmail, req)
      : { deliveredExternally: false, deliveryProvider: 'none', deliveryError: undefined };
  const { token, ttlMs } = createSessionForUser(userId, req, true);
  setSessionCookie(req, res, token, ttlMs);
  recordSecurityEvent(
    userId,
    'account_created',
    req,
    requiresVerification ? 'Account registered; verification pending' : 'Account registered'
  );
  const user = hydrateAuthUser(userId, realtimeHub.getOnlineUserIds());

  res.status(201).json({
    token,
    user,
    recoveryCode,
    requiresVerification,
    requireEmailVerification: requiresVerification,
    deliveredExternally: ver.deliveredExternally,
    deliveryError: ver.deliveredExternally ? undefined : ver.deliveryError,
    emailProvider: ver.deliveryProvider,
    emailProviderConfigured: isEmailProviderConfigured(),
  });
});

router.post('/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`login:${ip}`, 20, 60_000)) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
  }

  const { identifier, password, rememberMe, mfaCode } = req.body || {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) {
    return res.status(400).json({ error: 'Email or username and password are required.' });
  }

  const cleanId = normalizeLoginIdentifier(identifier);
  if (!cleanId) {
    return res.status(400).json({ error: 'Email or username and password are required.' });
  }
  const row = db.prepare(`
    SELECT id, password_hash, mfa_enabled, mfa_secret, mfa_backup_codes_json
    FROM users WHERE username = ? OR email = ?
  `).get(cleanId, cleanId.toLowerCase()) as
    | {
        id: number;
        password_hash: string;
        mfa_enabled: number;
        mfa_secret: string | null;
        mfa_backup_codes_json: string | null;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    if (row) recordSecurityEvent(row.id, 'login_failed', req, 'Incorrect password');
    return res.status(401).json({ error: 'Incorrect email/username or password. Please check your details and try again.' });
  }

  if (row.mfa_enabled === 1 && row.mfa_secret) {
    if (typeof mfaCode !== 'string' || !mfaCode.trim()) {
      return res.json({ mfaRequired: true });
    }
    const cleanMfa = mfaCode.trim();
    let mfaOk = verifyTotpCode(row.mfa_secret, cleanMfa);
    if (!mfaOk && row.mfa_backup_codes_json) {
      const hashes: string[] = JSON.parse(row.mfa_backup_codes_json);
      const hashed = sha256(cleanMfa.toUpperCase());
      const idx = hashes.indexOf(hashed);
      if (idx !== -1) {
        mfaOk = true;
        hashes.splice(idx, 1);
        db.prepare(`UPDATE users SET mfa_backup_codes_json = ? WHERE id = ?`).run(JSON.stringify(hashes), row.id);
        recordSecurityEvent(row.id, 'mfa_backup_used', req, 'Signed in with single-use MFA backup code');
      }
    }
    if (!mfaOk) {
      recordSecurityEvent(row.id, 'mfa_failed', req, 'Invalid 2FA verification code');
      return res.status(401).json({ error: 'Invalid 2-factor authentication code.', mfaRequired: true });
    }
  }

  const keepSignedIn = rememberMe !== false;
  const { token, ttlMs } = createSessionForUser(row.id, req, keepSignedIn);
  setSessionCookie(req, res, token, ttlMs);
  recordSecurityEvent(row.id, 'login_success', req, `Signed in (${summarizeUserAgent(req.headers['user-agent'] as string | undefined)})`);
  const user = hydrateAuthUser(row.id, realtimeHub.getOnlineUserIds());
  res.json({
    token,
    user,
    requireEmailVerification: isEmailVerificationRequired(),
    emailProviderConfigured: isEmailProviderConfigured(),
    emailProvider: getEmailProviderStatus().provider,
  });
});

router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionTokenHash) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(req.sessionTokenHash);
  }
  recordSecurityEvent(req.authUser!.id, 'logout', req, 'Signed out of session');
  res.clearCookie('relay_session', { path: '/' });
  res.json({ ok: true });
});

// Verification via signed link token (works with or without an active session)
router.post('/verify-email-link', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`verifylink:${ip}`, 15, 5 * 60_000)) {
    return res.status(429).json({ error: 'Too many verification attempts. Please wait a few minutes.' });
  }
  const { token } = req.body || {};
  if (typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Verification token is required.' });
  }
  const tokenHash = sha256(token.trim());
  const rec = db.prepare(`
    SELECT id, user_id, email, expires_at, used_at
    FROM email_verification_tokens
    WHERE token_hash = ?
  `).get(tokenHash) as
    | { id: number; user_id: number; email: string; expires_at: string; used_at: string | null }
    | undefined;

  if (!rec) {
    return res.status(400).json({ error: 'Verification link is invalid.' });
  }
  if (rec.used_at) {
    const existingUser = hydrateAuthUser(rec.user_id, realtimeHub.getOnlineUserIds());
    if (existingUser && existingUser.email_verified === 1 && existingUser.email.toLowerCase() === rec.email.toLowerCase()) {
      return res.json({ ok: true, alreadyVerified: true, user: existingUser });
    }
    return res.status(400).json({ error: 'This verification link has already been used or superseded.' });
  }
  if (new Date(rec.expires_at).getTime() <= Date.now()) {
    return res.status(400).json({ error: 'This verification link has expired. Request a new one.' });
  }

  db.transaction(() => {
    db.prepare(`UPDATE email_verification_tokens SET used_at = datetime('now') WHERE id = ?`).run(rec.id);
    db.prepare(`UPDATE users SET email_verified = 1, email_verify_token = NULL, email = ? WHERE id = ?`).run(rec.email, rec.user_id);
  })();
  recordSecurityEvent(rec.user_id, 'email_verified', req, `Email ${rec.email} verified via link`);
  const user = hydrateAuthUser(rec.user_id, realtimeHub.getOnlineUserIds());
  res.json({ ok: true, user });
});

router.post('/verify-email', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  if (!checkRateLimit(`verifycode:${userId}`, 8, 5 * 60_000)) {
    return res.status(429).json({ error: 'Too many verification code attempts. Please wait a few minutes or request a new code.' });
  }
  const { code, token } = req.body || {};
  const row = db.prepare(`SELECT email_verify_token, email_verified, email FROM users WHERE id = ?`).get(userId) as {
    email_verify_token: string | null;
    email_verified: number;
    email: string;
  };
  if (row.email_verified) {
    return res.json({ ok: true, user: hydrateAuthUser(userId, realtimeHub.getOnlineUserIds()) });
  }

  if (typeof token === 'string' && token.trim()) {
    const tokenHash = sha256(token.trim());
    const rec = db.prepare(`
      SELECT id, expires_at, used_at FROM email_verification_tokens
      WHERE token_hash = ? AND user_id = ?
    `).get(tokenHash, userId) as { id: number; expires_at: string; used_at: string | null } | undefined;
    if (!rec || rec.used_at || new Date(rec.expires_at).getTime() <= Date.now()) {
      return res.status(400).json({ error: 'Verification link is invalid or expired.' });
    }
    db.prepare(`UPDATE email_verification_tokens SET used_at = datetime('now') WHERE id = ?`).run(rec.id);
  } else {
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (!cleanCode) {
      return res.status(400).json({ error: 'Please enter the verification code from your email.' });
    }
    const cleanCodeHash = sha256(cleanCode);
    const rec = db.prepare(`
      SELECT id, expires_at, used_at FROM email_verification_tokens
      WHERE user_id = ? AND (short_code = ? OR UPPER(short_code) = ?) AND used_at IS NULL
      ORDER BY id DESC LIMIT 1
    `).get(userId, cleanCodeHash, cleanCode) as { id: number; expires_at: string; used_at: string | null } | undefined;

    const matchesLegacy = Boolean(row.email_verify_token && cleanCode === row.email_verify_token.toUpperCase());
    if (!rec && !matchesLegacy) {
      return res.status(400).json({ error: 'Invalid verification code.' });
    }
    if (rec) {
      if (new Date(rec.expires_at).getTime() <= Date.now()) {
        return res.status(400).json({ error: 'Verification code has expired. Please resend.' });
      }
      db.prepare(`UPDATE email_verification_tokens SET used_at = datetime('now') WHERE id = ?`).run(rec.id);
    }
  }

  db.prepare(`UPDATE users SET email_verified = 1, email_verify_token = NULL WHERE id = ?`).run(userId);
  recordSecurityEvent(userId, 'email_verified', req, `Email ${row.email} verified`);
  res.json({ ok: true, user: hydrateAuthUser(userId, realtimeHub.getOnlineUserIds()) });
});

router.post('/resend-verification', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  if (!checkRateLimit(`resend:${userId}`, 5, 60_000)) {
    return res.status(429).json({ error: 'Please wait a minute before requesting another verification email.' });
  }
  const u = db.prepare(`SELECT username, email, email_verified FROM users WHERE id = ?`).get(userId) as {
    username: string;
    email: string;
    email_verified: number;
  };
  if (u.email_verified) {
    return res.json({ ok: true, alreadyVerified: true });
  }
  const ver = await issueEmailVerification(userId, u.username, u.email, req);
  res.json({
    ok: true,
    deliveredExternally: ver.deliveredExternally,
    deliveryError: ver.deliveredExternally ? undefined : ver.deliveryError,
    emailProvider: ver.deliveryProvider,
    emailProviderConfigured: isEmailProviderConfigured(),
  });
});

router.post('/change-email', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const { newEmail, currentPassword } = req.body || {};
  if (typeof newEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const cleanEmail = newEmail.trim().toLowerCase();
  const row = db.prepare(`SELECT username, email, password_hash FROM users WHERE id = ?`).get(userId) as {
    username: string;
    email: string;
    password_hash: string;
  };

  // Require current password if email is already verified, or always verify password when provided
  if (req.authUser!.email_verified === 1) {
    if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, row.password_hash)) {
      return res.status(401).json({ error: 'Current password is required to change a verified email address.' });
    }
  } else if (typeof currentPassword === 'string' && currentPassword.length > 0 && !verifyPassword(currentPassword, row.password_hash)) {
    return res.status(401).json({ error: 'Password is incorrect.' });
  }

  const dup = db.prepare(`SELECT id FROM users WHERE email = ? AND id != ?`).get(cleanEmail, userId);
  if (dup) {
    return res.status(409).json({ error: 'That email address is already registered to another account.' });
  }

  db.prepare(`UPDATE users SET email = ?, email_verified = 0 WHERE id = ?`).run(cleanEmail, userId);
  const ver = await issueEmailVerification(userId, row.username, cleanEmail, req);
  recordSecurityEvent(userId, 'email_changed', req, `Changed email from ${row.email} to ${cleanEmail}`);
  const user = hydrateAuthUser(userId, realtimeHub.getOnlineUserIds());
  res.json({
    ok: true,
    user,
    deliveredExternally: ver.deliveredExternally,
    deliveryError: ver.deliveredExternally ? undefined : ver.deliveryError,
    emailProvider: ver.deliveryProvider,
    emailProviderConfigured: isEmailProviderConfigured(),
  });
});

// Non-enumerating forgot-password email link request
router.post('/forgot-password', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`forgot:${ip}`, 8, 60_000)) {
    return res.status(429).json({ error: 'Too many password reset requests. Please wait a minute.' });
  }

  const { emailOrUsername } = req.body || {};
  if (typeof emailOrUsername !== 'string' || !emailOrUsername.trim()) {
    return res.status(400).json({ error: 'Please enter your email address or username.' });
  }
  const clean = normalizeLoginIdentifier(emailOrUsername);
  const user = db.prepare(`SELECT id, username, email FROM users WHERE email = ? OR username = ?`).get(clean.toLowerCase(), clean) as
    | { id: number; username: string; email: string }
    | undefined;

  let deliveredExternally = false;
  if (user) {
    const rawToken = generateToken(24);
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`).run(user.id);
    db.prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(user.id, tokenHash, expiresAt);

    const resetUrl = `${getAppBaseUrl(getReqOrigin(req))}/reset-password?token=${rawToken}`;
    const delivery = await sendPasswordResetEmail({ to: user.email, username: user.username, resetUrl });
    deliveredExternally = delivery.deliveredExternally;
    recordSecurityEvent(user.id, 'password_reset_requested', req, 'Single-use 30m reset link generated');
  }

  // Strictly non-enumerating response
  res.json({
    ok: true,
    emailProviderConfigured: isEmailProviderConfigured(),
    deliveredExternally,
    message: isEmailProviderConfigured()
      ? 'If an account matches those details, a single-use password reset link has been sent to its email address.'
      : 'If an account matches those details, a single-use 30-minute reset link was generated on the server (no external email provider is configured; use your RLY recovery code or ask the Platform Owner for assistance).',
  });
});

router.post('/reset-password', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`reset:${ip}`, 10, 60_000)) {
    return res.status(429).json({ error: 'Too many attempts. Please wait a minute.' });
  }
  const { token, newPassword } = req.body || {};
  if (typeof token !== 'string' || !token.trim() || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'A valid reset token and a new password (min 8 chars) are required.' });
  }

  const tokenHash = sha256(token.trim());
  const rec = db.prepare(`SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?`).get(tokenHash) as
    | { id: number; user_id: number; expires_at: string; used_at: string | null }
    | undefined;

  if (!rec || rec.used_at || new Date(rec.expires_at).getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Password reset link is invalid or expired.' });
  }

  db.transaction(() => {
    db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(rec.id);
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), rec.user_id);
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(rec.user_id);
  })();
  recordSecurityEvent(rec.user_id, 'password_reset_completed', req, 'Password updated via reset link; older sessions revoked');
  res.json({ ok: true });
});

router.post('/recover', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`recover:${ip}`, 10, 60_000)) {
    return res.status(429).json({ error: 'Too many recovery attempts. Please wait.' });
  }

  const { identifier, recoveryCode, newPassword } = req.body || {};
  if (typeof identifier !== 'string' || typeof recoveryCode !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Identifier, recovery code, and new password are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }

  const cleanId = normalizeLoginIdentifier(identifier);
  const user = db.prepare(`SELECT id, recovery_code_hash FROM users WHERE username = ? OR email = ?`).get(cleanId, cleanId.toLowerCase()) as
    | { id: number; recovery_code_hash: string | null }
    | undefined;

  if (!user || !user.recovery_code_hash || user.recovery_code_hash !== sha256(recoveryCode.trim().toUpperCase())) {
    return res.status(401).json({ error: 'Invalid account or recovery code.' });
  }

  const nextRecovery = `RLY-${generateToken(6).toUpperCase()}`;
  db.prepare(`UPDATE users SET password_hash = ?, recovery_code_hash = ? WHERE id = ?`).run(
    hashPassword(newPassword),
    sha256(nextRecovery),
    user.id
  );
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(user.id);
  recordSecurityEvent(user.id, 'password_recovered', req, 'Password recovered via RLY code');
  res.json({ ok: true, newRecoveryCode: nextRecovery });
});

// Lost-email fallback request for Owner-assisted recovery
router.post('/recovery-request', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`recreq:${ip}`, 5, 60_000)) {
    return res.status(429).json({ error: 'Too many recovery requests. Please wait.' });
  }
  const { identifier, contactNote, details } = req.body || {};
  if (typeof identifier !== 'string' || !identifier.trim() || typeof contactNote !== 'string' || !contactNote.trim()) {
    return res.status(400).json({ error: 'Username/email and a way to reach you are required.' });
  }
  db.prepare(`
    INSERT INTO account_recovery_requests (identifier, contact_note, details)
    VALUES (?, ?, ?)
  `).run(
    identifier.trim().slice(0, 120),
    contactNote.trim().slice(0, 180),
    typeof details === 'string' ? details.trim().slice(0, 600) : ''
  );
  res.status(201).json({ ok: true, message: 'Recovery request logged for Platform Owner review.' });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = hydrateAuthUser(req.authUser!.id, realtimeHub.getOnlineUserIds());
  const providerStatus = getEmailProviderStatus();
  res.json({
    user,
    requireEmailVerification: isEmailVerificationRequired(),
    emailProviderConfigured: providerStatus.configured,
    emailProvider: providerStatus.provider,
  });
});

router.post('/regenerate-recovery', requireAuth, (req: AuthenticatedRequest, res) => {
  const newRecoveryCode = `RLY-${generateToken(6).toUpperCase()}`;
  db.prepare(`UPDATE users SET recovery_code_hash = ? WHERE id = ?`).run(sha256(newRecoveryCode), req.authUser!.id);
  recordSecurityEvent(req.authUser!.id, 'recovery_code_rotated', req, 'Generated new one-time recovery code');
  res.json({ recoveryCode: newRecoveryCode });
});

router.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'Current password and a new password (min 8 chars) are required.' });
  }
  const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.authUser!.id) as { password_hash: string };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), req.authUser!.id);
  recordSecurityEvent(req.authUser!.id, 'password_changed', req, 'Updated account password');
  res.json({ ok: true });
});

// TOTP MFA setup / enable / disable
router.post('/mfa/setup', requireAuth, (req: AuthenticatedRequest, res) => {
  const secret = generateBase32Secret(20);
  db.prepare(`UPDATE users SET mfa_pending_secret = ? WHERE id = ?`).run(secret, req.authUser!.id);
  const otpauthUri = buildOtpAuthUri(req.authUser!.username, secret);
  res.json({ secret, otpauthUri });
});

router.post('/mfa/enable', requireAuth, (req: AuthenticatedRequest, res) => {
  const { code } = req.body || {};
  const row = db.prepare(`SELECT mfa_pending_secret FROM users WHERE id = ?`).get(req.authUser!.id) as
    | { mfa_pending_secret: string | null }
    | undefined;
  if (!row?.mfa_pending_secret) {
    return res.status(400).json({ error: 'Start MFA setup first.' });
  }
  if (typeof code !== 'string' || !verifyTotpCode(row.mfa_pending_secret, code)) {
    return res.status(400).json({ error: 'Verification code did not match your authenticator app.' });
  }
  const backupCodes = Array.from({ length: 6 }, () => `RLY-MFA-${generateToken(3).toUpperCase()}`);
  const hashedBackups = backupCodes.map((c) => sha256(c));
  db.prepare(`
    UPDATE users SET mfa_enabled = 1, mfa_secret = ?, mfa_pending_secret = NULL, mfa_backup_codes_json = ?
    WHERE id = ?
  `).run(row.mfa_pending_secret, JSON.stringify(hashedBackups), req.authUser!.id);
  recordSecurityEvent(req.authUser!.id, 'mfa_enabled', req, 'Two-factor authentication enabled');
  res.json({ ok: true, backupCodes, user: hydrateAuthUser(req.authUser!.id, realtimeHub.getOnlineUserIds()) });
});

router.post('/mfa/disable', requireAuth, (req: AuthenticatedRequest, res) => {
  const { password } = req.body || {};
  const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.authUser!.id) as { password_hash: string };
  if (typeof password !== 'string' || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Enter your current password to disable 2FA.' });
  }
  db.prepare(`
    UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, mfa_pending_secret = NULL, mfa_backup_codes_json = NULL
    WHERE id = ?
  `).run(req.authUser!.id);
  recordSecurityEvent(req.authUser!.id, 'mfa_disabled', req, 'Two-factor authentication disabled');
  res.json({ ok: true, user: hydrateAuthUser(req.authUser!.id, realtimeHub.getOnlineUserIds()) });
});

// Active Sessions & Login History
router.get('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db.prepare(`
    SELECT rowid as id, token_hash, expires_at, user_agent, ip_address, device_label, last_used_at, created_at
    FROM sessions WHERE user_id = ?
    ORDER BY COALESCE(last_used_at, created_at) DESC
  `).all(req.authUser!.id) as any[];

  const sessions = rows.map((s) => ({
    id: s.id,
    device_label: s.device_label || summarizeUserAgent(s.user_agent),
    ip_address: s.ip_address || 'Unknown',
    last_used_at: s.last_used_at || s.created_at,
    created_at: s.created_at,
    expires_at: s.expires_at,
    is_current: s.token_hash === req.sessionTokenHash,
  }));

  const events = db.prepare(`
    SELECT id, event_type, ip_address, user_agent, details, created_at
    FROM security_events WHERE user_id = ?
    ORDER BY id DESC LIMIT 25
  `).all(req.authUser!.id);

  res.json({ sessions, events });
});

router.delete('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const sid = Number(req.params.id);
  const row = db.prepare(`SELECT token_hash FROM sessions WHERE rowid = ? AND user_id = ?`).get(sid, req.authUser!.id) as
    | { token_hash: string }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Session not found.' });
  db.prepare(`DELETE FROM sessions WHERE rowid = ? AND user_id = ?`).run(sid, req.authUser!.id);
  recordSecurityEvent(req.authUser!.id, 'session_revoked', req, `Revoked session #${sid}`);
  res.json({ ok: true, loggedOutCurrent: row.token_hash === req.sessionTokenHash });
});

router.post('/sessions/revoke-others', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`).run(req.authUser!.id, req.sessionTokenHash || '');
  recordSecurityEvent(req.authUser!.id, 'other_sessions_revoked', req, 'Signed out all other devices');
  res.json({ ok: true });
});

// Account Data Export
router.get('/export', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const user = hydrateAuthUser(userId);
  const communities = db.prepare(`
    SELECT c.id, c.name, c.description, cm.joined_at
    FROM communities c JOIN community_members cm ON cm.community_id = c.id
    WHERE cm.user_id = ?
  `).all(userId);
  const messages = db.prepare(`
    SELECT id, channel_id, conversation_id, content, created_at, edited_at
    FROM messages WHERE author_id = ? AND deleted_at IS NULL
    ORDER BY id DESC LIMIT 2000
  `).all(userId);
  const securityEvents = db.prepare(`
    SELECT event_type, ip_address, details, created_at
    FROM security_events WHERE user_id = ? ORDER BY id DESC LIMIT 100
  `).all(userId);

  recordSecurityEvent(userId, 'data_exported', req, 'Exported personal account archive');
  res.json({
    exported_at: new Date().toISOString(),
    account: user,
    communities,
    messages,
    securityEvents,
  });
});

// Account Deletion
router.delete('/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  if (req.authUser!.role === 'owner') {
    return res.status(400).json({ error: 'The sole Platform Owner account cannot be deleted directly.' });
  }
  const { password } = req.body || {};
  const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(userId) as { password_hash: string };
  if (typeof password !== 'string' || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Confirm your password to permanently delete your account.' });
  }
  db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
  res.clearCookie('relay_session', { path: '/' });
  res.json({ ok: true });
});

const VALID_PROFILE_THEMES = ['obsidian', 'cobalt', 'emerald', 'amber', 'aurora', 'cyberpunk', 'crimson', 'sakura', 'custom'];
const VALID_PROFILE_DECORATIONS = [
  'none',
  'pulse-ring',
  'titanium-frame',
  'orbit',
  'prism',
  'cyber-neon',
  'sakura-petal',
  'solar-flare',
  'holo-grid',
  'minimal-hairline',
  'frost-crystal',
  'crimson-edge',
];
const VALID_PROFILE_EFFECTS = ['none', 'aurora-drift', 'starfield', 'grid-shimmer', 'neon-scan', 'sakura-drift', 'ember-glow'];
const VALID_MSG_STYLES = ['cozy', 'compact', 'minimal'];

function sanitizeThemeConfigInput(tc: Record<string, any>, existingJson?: string) {
  let base: Record<string, any> = {};
  try {
    if (existingJson) base = JSON.parse(existingJson);
  } catch {}
  const merged = { ...base, ...tc };
  const isHex = (v: any) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  let sanitizedReportButton: Record<string, any> | undefined = undefined;
  if (merged.reportButton && typeof merged.reportButton === 'object') {
    const rb = merged.reportButton;
    const rawLabel = typeof rb.label === 'string' ? rb.label.trim().slice(0, 24) : '';
    sanitizedReportButton = {
      variant: ['outlined', 'solid', 'soft', 'minimal'].includes(rb.variant) ? rb.variant : 'outlined',
      color: isHex(rb.color) ? rb.color : '#EF4444',
      label: rawLabel || 'Report Account',
      placement: ['footer', 'header', 'both'].includes(rb.placement) ? rb.placement : 'footer',
      showIcon: rb.showIcon !== false,
    };
  }
  const sanitizeBlockButton = (bb: any) => {
    if (!bb || typeof bb !== 'object') return undefined;
    const rawLabel = typeof bb.label === 'string' ? bb.label.trim().slice(0, 24) : '';
    const rawUnblockLabel = typeof bb.unblockLabel === 'string' ? bb.unblockLabel.trim().slice(0, 24) : '';
    return {
      variant: ['outlined', 'solid', 'soft', 'minimal'].includes(bb.variant) ? bb.variant : 'outlined',
      color: isHex(bb.color) ? bb.color : '#F59E0B',
      label: rawLabel || 'Block User',
      unblockLabel: rawUnblockLabel || 'Unblock User',
      placement: ['footer', 'header', 'both'].includes(bb.placement) ? bb.placement : 'footer',
      showIcon: bb.showIcon !== false,
    };
  };
  const sanitizedBlockButton = sanitizeBlockButton(merged.blockButton);

  let sanitizedViewerOverrides: Record<string, any> | undefined = undefined;
  const baseOverrides =
    base.viewerOverrides && typeof base.viewerOverrides === 'object' && !Array.isArray(base.viewerOverrides)
      ? base.viewerOverrides
      : {};
  const incomingOverrides =
    tc.viewerOverrides && typeof tc.viewerOverrides === 'object' && !Array.isArray(tc.viewerOverrides)
      ? tc.viewerOverrides
      : null;
  const combinedOverrides = incomingOverrides ? { ...baseOverrides, ...incomingOverrides } : baseOverrides;
  const overrideEntries: [string, any][] = [];
  for (const [k, rawVal] of Object.entries(combinedOverrides)) {
    const uid = Number(k);
    if (!Number.isInteger(uid) || uid <= 0 || !rawVal || typeof rawVal !== 'object') continue;
    const v = rawVal as Record<string, any>;
    const hideCustomLook = Boolean(v.hideCustomLook);
    const muteUser = Boolean(v.muteUser);
    const previewAsBlocked = Boolean(v.previewAsBlocked);
    const hideBio = Boolean(v.hideBio);
    const hideBadges = Boolean(v.hideBadges);
    const hideBanner = Boolean(v.hideBanner);
    const customNote = typeof v.customNote === 'string' ? v.customNote.trim().slice(0, 120) : '';
    const customDisplayName = typeof v.customDisplayName === 'string' ? v.customDisplayName.trim().slice(0, 40) : '';
    const customStatus = typeof v.customStatus === 'string' ? v.customStatus.trim().slice(0, 80) : '';
    const customTheme = VALID_PROFILE_THEMES.includes(v.customTheme) && v.customTheme !== 'custom' ? v.customTheme : undefined;
    const customAccentColor = isHex(v.customAccentColor) ? v.customAccentColor : undefined;
    const customDecoration = VALID_PROFILE_DECORATIONS.includes(v.customDecoration) ? v.customDecoration : undefined;
    const customEffect = VALID_PROFILE_EFFECTS.includes(v.customEffect) ? v.customEffect : undefined;
    const customCardLayout = ['standard', 'compact', 'centered'].includes(v.customCardLayout) ? v.customCardLayout : undefined;
    const perUserBlockButton = v.blockButton === null ? undefined : sanitizeBlockButton(v.blockButton);
    if (
      !hideCustomLook &&
      !muteUser &&
      !previewAsBlocked &&
      !hideBio &&
      !hideBadges &&
      !hideBanner &&
      !customNote &&
      !customDisplayName &&
      !customStatus &&
      !customTheme &&
      !customAccentColor &&
      !customDecoration &&
      !customEffect &&
      !customCardLayout &&
      !perUserBlockButton
    ) {
      continue;
    }
    overrideEntries.push([
      String(uid),
      {
        hideCustomLook,
        muteUser,
        previewAsBlocked,
        ...(hideBio ? { hideBio: true } : {}),
        ...(hideBadges ? { hideBadges: true } : {}),
        ...(hideBanner ? { hideBanner: true } : {}),
        ...(customNote ? { customNote } : {}),
        ...(customDisplayName ? { customDisplayName } : {}),
        ...(customStatus ? { customStatus } : {}),
        ...(customTheme ? { customTheme } : {}),
        ...(customAccentColor ? { customAccentColor } : {}),
        ...(customDecoration ? { customDecoration } : {}),
        ...(customEffect ? { customEffect } : {}),
        ...(customCardLayout ? { customCardLayout } : {}),
        ...(perUserBlockButton ? { blockButton: perUserBlockButton } : {}),
      },
    ]);
    if (overrideEntries.length >= 200) break;
  }
  if (overrideEntries.length > 0) {
    sanitizedViewerOverrides = Object.fromEntries(overrideEntries);
  }

  let sanitizedBlockSettings: Record<string, any> | undefined = undefined;
  if (merged.blockSettings && typeof merged.blockSettings === 'object') {
    const baseBs = base.blockSettings && typeof base.blockSettings === 'object' ? base.blockSettings : {};
    const incBs = tc.blockSettings && typeof tc.blockSettings === 'object' ? tc.blockSettings : {};
    const bs = { ...baseBs, ...incBs };
    sanitizedBlockSettings = {
      showBlockSectionOnProfiles: bs.showBlockSectionOnProfiles !== false,
      defaultHideBlockedTheme: bs.defaultHideBlockedTheme !== false,
      hideBlockedMessages: Boolean(bs.hideBlockedMessages),
    };
  }

  return {
    primaryColor: isHex(merged.primaryColor) ? merged.primaryColor : undefined,
    secondaryColor: isHex(merged.secondaryColor) ? merged.secondaryColor : undefined,
    accentColor: isHex(merged.accentColor) ? merged.accentColor : undefined,
    backgroundColor: isHex(merged.backgroundColor) ? merged.backgroundColor : undefined,
    textColor: isHex(merged.textColor) ? merged.textColor : undefined,
    borderColor: isHex(merged.borderColor) ? merged.borderColor : undefined,
    gradientEnabled: Boolean(merged.gradientEnabled),
    gradientColors: Array.isArray(merged.gradientColors)
      ? merged.gradientColors.filter((c: any) => isHex(c)).slice(0, 3)
      : undefined,
    gradientAngle: Number.isFinite(Number(merged.gradientAngle)) ? Math.max(0, Math.min(360, Number(merged.gradientAngle))) : 135,
    opacity: Number.isFinite(Number(merged.opacity)) ? Math.max(25, Math.min(100, Number(merged.opacity))) : 100,
    intensity: Number.isFinite(Number(merged.intensity)) ? Math.max(10, Math.min(100, Number(merged.intensity))) : 80,
    bannerOverlay: ['none', 'dark', 'cobalt', 'crimson', 'aurora'].includes(merged.bannerOverlay) ? merged.bannerOverlay : 'none',
    glowEffect: ['none', 'soft', 'neon', 'prism'].includes(merged.glowEffect) ? merged.glowEffect : 'none',
    borderEffect: ['none', 'solid', 'gradient', 'glow'].includes(merged.borderEffect) ? merged.borderEffect : 'none',
    patternEffect: ['none', 'dots', 'grid', 'diagonal'].includes(merged.patternEffect) ? merged.patternEffect : 'none',
    cardLayout: ['standard', 'compact', 'centered'].includes(merged.cardLayout) ? merged.cardLayout : 'standard',
    statusStyle: ['subtle', 'pill', 'accent'].includes(merged.statusStyle) ? merged.statusStyle : 'subtle',
    reportButton: sanitizedReportButton,
    blockButton: sanitizedBlockButton,
    viewerOverrides: sanitizedViewerOverrides,
    blockSettings: sanitizedBlockSettings,
  };
}

function serializeSavedThemeRow(r: any) {
  let parsed = {};
  try {
    parsed = JSON.parse(r.theme_config_json || '{}');
  } catch {}
  return {
    id: r.id,
    user_id: r.user_id,
    name: r.name,
    profile_theme: r.profile_theme,
    accent_color: r.accent_color,
    profile_decoration: r.profile_decoration,
    profile_effect: r.profile_effect,
    theme_config: parsed,
    avatar_url: r.avatar_url || '',
    banner_url: r.banner_url || '',
    chat_background: r.chat_background || 'default',
    message_style: r.message_style || 'cozy',
    animations_enabled: r.animations_enabled ?? 1,
    display_name: r.display_name || '',
    bio: r.bio || '',
    custom_status: r.custom_status || '',
    is_autosave: r.is_autosave ?? 0,
    updated_at: r.updated_at || null,
    created_at: r.created_at,
  };
}

function getUserSavedThemes(userId: number) {
  const rows = db
    .prepare(`SELECT * FROM saved_themes WHERE user_id = ? ORDER BY is_autosave DESC, COALESCE(updated_at, created_at) DESC, id DESC`)
    .all(userId) as any[];
  return rows.map(serializeSavedThemeRow);
}

function upsertAutoSavedLook(userId: number, label = 'Previous Look (Auto-Saved)') {
  const current = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as Record<string, any> | undefined;
  if (!current) return;
  const existingAuto = db.prepare(`SELECT id FROM saved_themes WHERE user_id = ? AND is_autosave = 1 LIMIT 1`).get(userId) as
    | { id: number }
    | undefined;
  if (existingAuto) {
    db.prepare(`
      UPDATE saved_themes SET
        name = ?,
        profile_theme = ?,
        accent_color = ?,
        profile_decoration = ?,
        profile_effect = ?,
        theme_config_json = ?,
        avatar_url = ?,
        banner_url = ?,
        chat_background = ?,
        message_style = ?,
        animations_enabled = ?,
        display_name = ?,
        bio = ?,
        custom_status = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      label.slice(0, 48),
      current.profile_theme || 'obsidian',
      current.accent_color || '#3B82F6',
      current.profile_decoration || 'none',
      current.profile_effect || 'none',
      current.theme_config_json || '{}',
      current.avatar_url || '',
      current.banner_url || '',
      current.chat_background || 'default',
      current.message_style || 'cozy',
      current.animations_enabled ?? 1,
      current.display_name || '',
      current.bio || '',
      current.custom_status || '',
      existingAuto.id
    );
  } else {
    db.prepare(`
      INSERT INTO saved_themes (
        user_id, name, profile_theme, accent_color, profile_decoration, profile_effect, theme_config_json,
        avatar_url, banner_url, chat_background, message_style, animations_enabled, display_name, bio, custom_status,
        is_autosave, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
    `).run(
      userId,
      label.slice(0, 48),
      current.profile_theme || 'obsidian',
      current.accent_color || '#3B82F6',
      current.profile_decoration || 'none',
      current.profile_effect || 'none',
      current.theme_config_json || '{}',
      current.avatar_url || '',
      current.banner_url || '',
      current.chat_background || 'default',
      current.message_style || 'cozy',
      current.animations_enabled ?? 1,
      current.display_name || '',
      current.bio || '',
      current.custom_status || ''
    );
  }
}

router.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const b = req.body || {};

  if (b.avatar_url !== undefined && !isValidSafeUrl(b.avatar_url)) {
    return res.status(400).json({ error: 'Invalid avatar URL.' });
  }
  if (b.banner_url !== undefined && !isValidSafeUrl(b.banner_url)) {
    return res.status(400).json({ error: 'Invalid banner URL.' });
  }

  if (b.phone !== undefined) {
    if (typeof b.phone !== 'string') {
      return res.status(400).json({ error: 'Invalid phone number format.' });
    }
    const normalizedPhone = b.phone.trim().replace(/[\s\-().]/g, '');
    if (normalizedPhone !== '' && !/^\+?[1-9]\d{6,14}$/.test(normalizedPhone)) {
      return res.status(400).json({ error: 'Enter a valid international phone number (e.g. +1 415 555 0199).' });
    }
  }

  if (typeof b.status_presence === 'string' && ['online', 'idle', 'dnd', 'offline'].includes(b.status_presence)) {
    db.prepare(`UPDATE users SET status_presence = ? WHERE id = ?`).run(b.status_presence, userId);
  }
  if (typeof b.timezone === 'string' && b.timezone.trim()) {
    db.prepare(`UPDATE users SET timezone = ? WHERE id = ?`).run(b.timezone.trim().slice(0, 64), userId);
  }
  if (typeof b.locale === 'string' && b.locale.trim()) {
    db.prepare(`UPDATE users SET locale = ? WHERE id = ?`).run(b.locale.trim().slice(0, 24), userId);
  }

  const current = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as Record<string, any>;
  const validPrivacyDm = ['everyone', 'friends', 'nobody'];
  const validPrivacyFr = ['everyone', 'mutuals', 'nobody'];
  const validPrivacyProfileView = ['everyone', 'mutuals', 'friends', 'nobody'];
  const validProfileCardVisibility = ['full', 'minimal'];
  const validDateFormats = ['auto', 'mdy', 'dmy', 'ymd'];
  const validTimeFormats = ['auto', '12h', '24h'];

  let nextThemeConfigJson = current.theme_config_json || '{}';
  if (b.theme_config && typeof b.theme_config === 'object') {
    const sanitized = sanitizeThemeConfigInput(b.theme_config, current.theme_config_json);
    nextThemeConfigJson = JSON.stringify(sanitized);
  }

  const DEFAULT_BANNER = '/src/assets/images/relay_banner_cosmos_1795682020310.jpg';
  const currentHasCustomLook =
    (current.profile_theme && current.profile_theme !== 'obsidian') ||
    (current.profile_decoration && current.profile_decoration !== 'none') ||
    (current.profile_effect && current.profile_effect !== 'none') ||
    (current.accent_color && current.accent_color.toUpperCase() !== '#3B82F6') ||
    Boolean(current.avatar_url) ||
    Boolean(current.banner_url && current.banner_url !== DEFAULT_BANNER) ||
    Boolean(current.theme_config_json && current.theme_config_json !== '{}');

  const nonLookThemeKeys = new Set(['reportButton', 'blockButton', 'viewerOverrides', 'blockSettings']);
  const isChangingVisualLook =
    (typeof b.profile_theme === 'string' && VALID_PROFILE_THEMES.includes(b.profile_theme) && b.profile_theme !== current.profile_theme) ||
    (typeof b.accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.accent_color) && b.accent_color.toLowerCase() !== String(current.accent_color || '').toLowerCase()) ||
    (typeof b.profile_decoration === 'string' && VALID_PROFILE_DECORATIONS.includes(b.profile_decoration) && b.profile_decoration !== current.profile_decoration) ||
    (typeof b.profile_effect === 'string' && VALID_PROFILE_EFFECTS.includes(b.profile_effect) && b.profile_effect !== current.profile_effect) ||
    (typeof b.banner_url === 'string' && b.banner_url !== current.banner_url) ||
    (typeof b.avatar_url === 'string' && b.avatar_url !== current.avatar_url) ||
    (b.theme_config &&
      typeof b.theme_config === 'object' &&
      Object.keys(b.theme_config).some((k) => !nonLookThemeKeys.has(k)) &&
      nextThemeConfigJson !== (current.theme_config_json || '{}'));

  if (currentHasCustomLook && isChangingVisualLook) {
    upsertAutoSavedLook(userId, 'Previous Look (Auto-Saved)');
  }

  let nextStatusExpiresAt: string | null = current.status_expires_at ?? null;
  if (b.status_expires_in_minutes === null || b.status_expires_in_minutes === 0 || b.status_expires_in_minutes === '') {
    nextStatusExpiresAt = null;
  } else if (b.status_expires_in_minutes !== undefined) {
    const mins = Math.max(5, Math.min(10080, Number(b.status_expires_in_minutes) || 60));
    nextStatusExpiresAt = new Date(Date.now() + mins * 60_000).toISOString();
  }

  db.prepare(`
    UPDATE profiles SET
      display_name = ?,
      bio = ?,
      custom_status = ?,
      status_expires_at = ?,
      avatar_url = ?,
      banner_url = ?,
      accent_color = ?,
      profile_theme = ?,
      profile_decoration = ?,
      profile_effect = ?,
      theme_config_json = ?,
      animations_enabled = ?,
      chat_background = ?,
      message_style = ?,
      privacy_dm = ?,
      privacy_friend_req = ?,
      privacy_profile_view = ?,
      profile_card_visibility = ?,
      show_timezone = ?,
      sound_notifications = ?,
      desktop_notifications = ?,
      dnd_mode = ?,
      onboarding_completed = ?,
      language = ?,
      date_format = ?,
      time_format = ?,
      phone = ?
    WHERE user_id = ?
  `).run(
    typeof b.display_name === 'string' && b.display_name.trim() ? b.display_name.trim().slice(0, 40) : current.display_name,
    typeof b.bio === 'string' ? b.bio.slice(0, 300) : current.bio,
    typeof b.custom_status === 'string' ? b.custom_status.slice(0, 80) : current.custom_status,
    nextStatusExpiresAt,
    typeof b.avatar_url === 'string' ? b.avatar_url.slice(0, 500) : current.avatar_url,
    typeof b.banner_url === 'string' ? b.banner_url.slice(0, 500) : current.banner_url,
    typeof b.accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.accent_color) ? b.accent_color : current.accent_color,
    VALID_PROFILE_THEMES.includes(b.profile_theme) ? b.profile_theme : current.profile_theme,
    VALID_PROFILE_DECORATIONS.includes(b.profile_decoration) ? b.profile_decoration : current.profile_decoration,
    VALID_PROFILE_EFFECTS.includes(b.profile_effect) ? b.profile_effect : current.profile_effect,
    nextThemeConfigJson,
    b.animations_enabled !== undefined ? (b.animations_enabled ? 1 : 0) : current.animations_enabled,
    typeof b.chat_background === 'string' ? b.chat_background.slice(0, 64) : current.chat_background,
    VALID_MSG_STYLES.includes(b.message_style) ? b.message_style : current.message_style,
    validPrivacyDm.includes(b.privacy_dm) ? b.privacy_dm : current.privacy_dm,
    validPrivacyFr.includes(b.privacy_friend_req) ? b.privacy_friend_req : current.privacy_friend_req,
    validPrivacyProfileView.includes(b.privacy_profile_view) ? b.privacy_profile_view : current.privacy_profile_view || 'everyone',
    validProfileCardVisibility.includes(b.profile_card_visibility) ? b.profile_card_visibility : current.profile_card_visibility || 'full',
    b.show_timezone !== undefined ? (b.show_timezone ? 1 : 0) : current.show_timezone,
    b.sound_notifications !== undefined ? (b.sound_notifications ? 1 : 0) : current.sound_notifications,
    b.desktop_notifications !== undefined ? (b.desktop_notifications ? 1 : 0) : current.desktop_notifications,
    b.dnd_mode !== undefined ? (b.dnd_mode ? 1 : 0) : current.dnd_mode,
    b.onboarding_completed !== undefined ? (b.onboarding_completed ? 1 : 0) : current.onboarding_completed ?? 0,
    typeof b.language === 'string' && b.language.trim() ? b.language.trim().slice(0, 12) : current.language || 'en',
    validDateFormats.includes(b.date_format) ? b.date_format : current.date_format || 'auto',
    validTimeFormats.includes(b.time_format) ? b.time_format : current.time_format || 'auto',
    typeof b.phone === 'string' ? b.phone.trim().slice(0, 32) : current.phone || '',
    userId
  );

  const updated = hydrateAuthUser(userId, realtimeHub.getOnlineUserIds());
  realtimeHub.broadcastUserProfileUpdate(userId);
  res.json({ user: updated, themes: getUserSavedThemes(userId) });
});

router.post('/profile/reset', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  upsertAutoSavedLook(userId, 'Previous Look (Before Reset)');
  db.prepare(`
    UPDATE profiles SET
      accent_color = '#3B82F6',
      profile_theme = 'obsidian',
      profile_decoration = 'none',
      profile_effect = 'none',
      theme_config_json = '{}',
      chat_background = 'default',
      message_style = 'cozy'
    WHERE user_id = ?
  `).run(userId);
  realtimeHub.broadcastUserProfileUpdate(userId);
  res.json({
    user: hydrateAuthUser(userId, realtimeHub.getOnlineUserIds()),
    themes: getUserSavedThemes(userId),
  });
});

router.get('/themes', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ themes: getUserSavedThemes(req.authUser!.id) });
});

router.post('/themes', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const b = req.body || {};
  const { name, profile_theme, accent_color, profile_decoration, profile_effect, theme_config } = b;
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Look name is required.' });
  }
  if (b.avatar_url !== undefined && !isValidSafeUrl(b.avatar_url)) {
    return res.status(400).json({ error: 'Invalid avatar URL.' });
  }
  if (b.banner_url !== undefined && !isValidSafeUrl(b.banner_url)) {
    return res.status(400).json({ error: 'Invalid banner URL.' });
  }

  const current = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as Record<string, any>;
  const cleanAccent =
    typeof accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent_color)
      ? accent_color
      : current?.accent_color || '#3B82F6';
  const tcSanitized =
    theme_config && typeof theme_config === 'object'
      ? sanitizeThemeConfigInput(theme_config)
      : JSON.parse(current?.theme_config_json || '{}');

  const cleanTheme = VALID_PROFILE_THEMES.includes(profile_theme)
    ? profile_theme
    : current?.profile_theme || 'obsidian';
  const cleanDecoration = VALID_PROFILE_DECORATIONS.includes(profile_decoration)
    ? profile_decoration
    : current?.profile_decoration || 'none';
  const cleanEffect = VALID_PROFILE_EFFECTS.includes(profile_effect)
    ? profile_effect
    : current?.profile_effect || 'none';
  const cleanAvatar = typeof b.avatar_url === 'string' ? b.avatar_url.slice(0, 500) : current?.avatar_url || '';
  const cleanBanner = typeof b.banner_url === 'string' ? b.banner_url.slice(0, 500) : current?.banner_url || '';
  const cleanChatBg = typeof b.chat_background === 'string' ? b.chat_background.slice(0, 64) : current?.chat_background || 'default';
  const cleanMsgStyle = VALID_MSG_STYLES.includes(b.message_style) ? b.message_style : current?.message_style || 'cozy';
  const cleanAnim = b.animations_enabled !== undefined ? (b.animations_enabled ? 1 : 0) : current?.animations_enabled ?? 1;
  const cleanDisplay = typeof b.display_name === 'string' ? b.display_name.trim().slice(0, 40) : current?.display_name || '';
  const cleanBio = typeof b.bio === 'string' ? b.bio.slice(0, 300) : current?.bio || '';
  const cleanStatus = typeof b.custom_status === 'string' ? b.custom_status.slice(0, 80) : current?.custom_status || '';

  const info = db.prepare(`
    INSERT INTO saved_themes (
      user_id, name, profile_theme, accent_color, profile_decoration, profile_effect, theme_config_json,
      avatar_url, banner_url, chat_background, message_style, animations_enabled, display_name, bio, custom_status,
      is_autosave, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'))
  `).run(
    userId,
    name.trim().slice(0, 40),
    cleanTheme,
    cleanAccent,
    cleanDecoration,
    cleanEffect,
    JSON.stringify(tcSanitized),
    cleanAvatar,
    cleanBanner,
    cleanChatBg,
    cleanMsgStyle,
    cleanAnim,
    cleanDisplay,
    cleanBio,
    cleanStatus
  );
  const row = db.prepare(`SELECT * FROM saved_themes WHERE id = ?`).get(info.lastInsertRowid) as any;
  res.status(201).json({ theme: serializeSavedThemeRow(row) });
});

router.post('/themes/:id/apply', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const tid = Number(req.params.id);
  const row = db.prepare(`SELECT * FROM saved_themes WHERE id = ? AND user_id = ?`).get(tid, userId) as any;
  if (!row) return res.status(404).json({ error: 'Saved look not found.' });

  if (!isValidSafeUrl(row.avatar_url) || !isValidSafeUrl(row.banner_url)) {
    return res.status(400).json({ error: 'Saved look contains an unsafe media URL.' });
  }

  // Remember the user's current look before switching (unless restoring the auto-backup itself)
  if (row.is_autosave !== 1) {
    upsertAutoSavedLook(userId, 'Previous Look (Auto-Saved)');
  }

  const current = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as Record<string, any>;
  const includeIdentity = req.body?.includeIdentity !== false;

  const nextDisplay = includeIdentity && row.display_name ? String(row.display_name).slice(0, 40) : current.display_name;
  const nextBio = includeIdentity && row.bio !== undefined && row.bio !== null ? String(row.bio).slice(0, 300) : current.bio;
  const nextStatus =
    includeIdentity && row.custom_status !== undefined && row.custom_status !== null
      ? String(row.custom_status).slice(0, 80)
      : current.custom_status;

  db.prepare(`
    UPDATE profiles SET
      display_name = ?,
      bio = ?,
      custom_status = ?,
      avatar_url = ?,
      banner_url = ?,
      accent_color = ?,
      profile_theme = ?,
      profile_decoration = ?,
      profile_effect = ?,
      theme_config_json = ?,
      animations_enabled = ?,
      chat_background = ?,
      message_style = ?
    WHERE user_id = ?
  `).run(
    nextDisplay,
    nextBio,
    nextStatus,
    row.avatar_url !== undefined && row.avatar_url !== null ? String(row.avatar_url).slice(0, 500) : current.avatar_url,
    row.banner_url !== undefined && row.banner_url !== null ? String(row.banner_url).slice(0, 500) : current.banner_url,
    /^#[0-9a-fA-F]{6}$/.test(row.accent_color) ? row.accent_color : current.accent_color,
    VALID_PROFILE_THEMES.includes(row.profile_theme) ? row.profile_theme : 'obsidian',
    VALID_PROFILE_DECORATIONS.includes(row.profile_decoration) ? row.profile_decoration : 'none',
    VALID_PROFILE_EFFECTS.includes(row.profile_effect) ? row.profile_effect : 'none',
    row.theme_config_json || '{}',
    row.animations_enabled !== undefined ? (row.animations_enabled ? 1 : 0) : 1,
    typeof row.chat_background === 'string' && row.chat_background ? row.chat_background.slice(0, 64) : 'default',
    VALID_MSG_STYLES.includes(row.message_style) ? row.message_style : 'cozy',
    userId
  );

  const updated = hydrateAuthUser(userId, realtimeHub.getOnlineUserIds());
  realtimeHub.broadcastUserProfileUpdate(userId);

  res.json({
    user: updated,
    themes: getUserSavedThemes(userId),
  });
});

router.delete('/themes/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const tid = Number(req.params.id);
  const row = db.prepare(`SELECT id FROM saved_themes WHERE id = ? AND user_id = ?`).get(tid, req.authUser!.id);
  if (!row) return res.status(404).json({ error: 'Saved theme not found.' });
  db.prepare(`DELETE FROM saved_themes WHERE id = ?`).run(tid);
  res.json({ ok: true });
});

export default router;
