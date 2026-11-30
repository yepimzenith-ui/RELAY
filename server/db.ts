import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const dbPath = process.env.DATABASE_PATH || path.resolve(process.cwd(), 'relay.db');
export const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'moderator', 'owner')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      email_verify_token TEXT,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      locale TEXT NOT NULL DEFAULT 'en-US',
      status_presence TEXT NOT NULL DEFAULT 'online' CHECK(status_presence IN ('online', 'idle', 'dnd', 'offline')),
      account_status TEXT NOT NULL DEFAULT 'active' CHECK(account_status IN ('active', 'timed_out', 'suspended', 'banned')),
      timeout_until TEXT,
      suspension_until TEXT,
      ban_until TEXT,
      ban_reason TEXT,
      recovery_code_hash TEXT,
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      custom_status TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '/src/assets/images/relay_banner_cosmos_1795682020310.jpg',
      accent_color TEXT NOT NULL DEFAULT '#3B82F6',
      profile_theme TEXT NOT NULL DEFAULT 'obsidian',
      profile_decoration TEXT NOT NULL DEFAULT 'none',
      profile_effect TEXT NOT NULL DEFAULT 'none',
      animations_enabled INTEGER NOT NULL DEFAULT 1,
      chat_background TEXT NOT NULL DEFAULT 'default',
      message_style TEXT NOT NULL DEFAULT 'cozy',
      privacy_dm TEXT NOT NULL DEFAULT 'everyone',
      privacy_friend_req TEXT NOT NULL DEFAULT 'everyone',
      privacy_profile_view TEXT NOT NULL DEFAULT 'everyone',
      profile_card_visibility TEXT NOT NULL DEFAULT 'full',
      show_timezone INTEGER NOT NULL DEFAULT 1,
      sound_notifications INTEGER NOT NULL DEFAULT 1,
      desktop_notifications INTEGER NOT NULL DEFAULT 0,
      dnd_mode INTEGER NOT NULL DEFAULT 0,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      language TEXT NOT NULL DEFAULT 'en',
      date_format TEXT NOT NULL DEFAULT 'auto',
      time_format TEXT NOT NULL DEFAULT 'auto',
      phone TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS moderator_permissions (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      is_disabled INTEGER NOT NULL DEFAULT 0,
      moderation_level INTEGER NOT NULL DEFAULT 1,
      can_ban_users INTEGER NOT NULL DEFAULT 0,
      can_unban_users INTEGER NOT NULL DEFAULT 0,
      can_suspend_accounts INTEGER NOT NULL DEFAULT 0,
      can_unsuspend_accounts INTEGER NOT NULL DEFAULT 0,
      can_timeout_users INTEGER NOT NULL DEFAULT 1,
      can_delete_messages INTEGER NOT NULL DEFAULT 1,
      can_review_reports INTEGER NOT NULL DEFAULT 1,
      can_add_badges INTEGER NOT NULL DEFAULT 0,
      can_remove_badges INTEGER NOT NULL DEFAULT 0,
      can_manage_communities INTEGER NOT NULL DEFAULT 0,
      can_view_moderation_logs INTEGER NOT NULL DEFAULT 1,
      can_manage_moderators INTEGER NOT NULL DEFAULT 0,
      can_edit_platform_settings INTEGER NOT NULL DEFAULT 0,
      can_issue_warnings INTEGER NOT NULL DEFAULT 1,
      updated_by INTEGER REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      icon_key TEXT NOT NULL DEFAULT 'shield',
      color TEXT NOT NULL DEFAULT '#3B82F6',
      is_protected INTEGER NOT NULL DEFAULT 0,
      community_id INTEGER,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
      awarded_by INTEGER REFERENCES users(id),
      note TEXT,
      awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, badge_id)
    );

    CREATE TABLE IF NOT EXISTS friends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_a, user_b)
    );

    CREATE TABLE IF NOT EXISTS friend_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(sender_id, receiver_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS communities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '/src/assets/images/relay_banner_horizon_1795682020091.jpg',
      owner_id INTEGER REFERENCES users(id),
      welcome_message TEXT NOT NULL DEFAULT 'Welcome to the community!',
      rules TEXT NOT NULL DEFAULT 'Be respectful, keep channels on topic, and follow platform guidelines.',
      is_discoverable INTEGER NOT NULL DEFAULT 1,
      invite_code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      category_id INTEGER REFERENCES community_categories(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'text' CHECK(type IN ('text', 'voice', 'announcement')),
      is_private INTEGER NOT NULL DEFAULT 0,
      allowed_role_ids TEXT NOT NULL DEFAULT '[]',
      slowmode_seconds INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#94A3B8',
      position INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS community_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      nickname TEXT,
      muted_until TEXT,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(community_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS community_member_roles (
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id INTEGER NOT NULL REFERENCES community_roles(id) ON DELETE CASCADE,
      PRIMARY KEY (community_id, user_id, role_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL DEFAULT 'dm' CHECK(type IN ('dm', 'group')),
      name TEXT,
      icon_url TEXT,
      owner_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_participants (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_read_message_id INTEGER DEFAULT 0,
      is_muted INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER REFERENCES channels(id) ON DELETE CASCADE,
      conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL DEFAULT '',
      reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      sticker_id INTEGER,
      gif_url TEXT,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      edited_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS message_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS custom_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      community_id INTEGER REFERENCES communities(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('emoji', 'sticker', 'sound')),
      name TEXT NOT NULL,
      shortcode TEXT NOT NULL,
      asset_url TEXT NOT NULL,
      is_animated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      target_message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      community_id INTEGER REFERENCES communities(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'investigating', 'resolved', 'dismissed')),
      assigned_mod_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      resolution_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS enforcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      moderator_id INTEGER NOT NULL REFERENCES users(id),
      type TEXT NOT NULL CHECK(type IN ('warning', 'timeout', 'ban', 'suspension')),
      reason TEXT NOT NULL,
      duration_minutes INTEGER,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      report_id INTEGER REFERENCES reports(id) ON DELETE SET NULL,
      revoked_by INTEGER REFERENCES users(id),
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS appeals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      enforcement_id INTEGER NOT NULL REFERENCES enforcements(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id),
      reviewer_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS moderation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      moderator_id INTEGER NOT NULL REFERENCES users(id),
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      reason TEXT,
      duration_label TEXT,
      report_id INTEGER,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_target TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by INTEGER REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media_uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uploader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      url TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'general',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      short_code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS account_recovery_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identifier TEXT NOT NULL,
      contact_note TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'resolved', 'dismissed')),
      resolved_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS saved_themes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      profile_theme TEXT NOT NULL DEFAULT 'obsidian',
      accent_color TEXT NOT NULL DEFAULT '#3B82F6',
      profile_decoration TEXT NOT NULL DEFAULT 'none',
      profile_effect TEXT NOT NULL DEFAULT 'none',
      theme_config_json TEXT NOT NULL DEFAULT '{}',
      avatar_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '',
      chat_background TEXT NOT NULL DEFAULT 'default',
      message_style TEXT NOT NULL DEFAULT 'cozy',
      animations_enabled INTEGER NOT NULL DEFAULT 1,
      display_name TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      custom_status TEXT NOT NULL DEFAULT '',
      is_autosave INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sound_favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      asset_id INTEGER NOT NULL REFERENCES custom_assets(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, asset_id)
    );

    CREATE TABLE IF NOT EXISTS community_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      reason TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_bans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      moderator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(community_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_mod_logs_created ON moderation_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_security_events_user ON security_events(user_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_comm_audit_logs ON community_audit_logs(community_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_comm_bans ON community_bans(community_id, user_id);
  `);

  // Safe schema migrations for existing SQLite databases
  const userCols = (db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[]).map((c) => c.name);
  if (!userCols.includes('mfa_enabled')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userCols.includes('mfa_secret')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_secret TEXT`);
  }
  if (!userCols.includes('mfa_pending_secret')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_pending_secret TEXT`);
  }
  if (!userCols.includes('mfa_backup_codes_json')) {
    db.exec(`ALTER TABLE users ADD COLUMN mfa_backup_codes_json TEXT`);
  }

  const sessCols = (db.prepare(`PRAGMA table_info(sessions)`).all() as { name: string }[]).map((c) => c.name);
  if (!sessCols.includes('ip_address')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN ip_address TEXT`);
  }
  if (!sessCols.includes('device_label')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN device_label TEXT`);
  }
  if (!sessCols.includes('last_used_at')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN last_used_at TEXT`);
  }

  const profileCols = (db.prepare(`PRAGMA table_info(profiles)`).all() as { name: string }[]).map((c) => c.name);
  if (!profileCols.includes('onboarding_completed')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1`);
  }
  if (!profileCols.includes('language')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN language TEXT NOT NULL DEFAULT 'en'`);
  }
  if (!profileCols.includes('date_format')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN date_format TEXT NOT NULL DEFAULT 'auto'`);
  }
  if (!profileCols.includes('time_format')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN time_format TEXT NOT NULL DEFAULT 'auto'`);
  }
  if (!profileCols.includes('phone')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN phone TEXT NOT NULL DEFAULT ''`);
  }
  if (!profileCols.includes('theme_config_json')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN theme_config_json TEXT NOT NULL DEFAULT '{}'`);
  }
  if (!profileCols.includes('status_expires_at')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN status_expires_at TEXT`);
  }
  if (!profileCols.includes('privacy_profile_view')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN privacy_profile_view TEXT NOT NULL DEFAULT 'everyone'`);
  }
  if (!profileCols.includes('profile_card_visibility')) {
    db.exec(`ALTER TABLE profiles ADD COLUMN profile_card_visibility TEXT NOT NULL DEFAULT 'full'`);
  }

  const savedThemeCols = (db.prepare(`PRAGMA table_info(saved_themes)`).all() as { name: string }[]).map((c) => c.name);
  if (!savedThemeCols.includes('avatar_url')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!savedThemeCols.includes('banner_url')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN banner_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!savedThemeCols.includes('chat_background')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN chat_background TEXT NOT NULL DEFAULT 'default'`);
  }
  if (!savedThemeCols.includes('message_style')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN message_style TEXT NOT NULL DEFAULT 'cozy'`);
  }
  if (!savedThemeCols.includes('animations_enabled')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN animations_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!savedThemeCols.includes('display_name')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN display_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!savedThemeCols.includes('bio')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN bio TEXT NOT NULL DEFAULT ''`);
  }
  if (!savedThemeCols.includes('custom_status')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN custom_status TEXT NOT NULL DEFAULT ''`);
  }
  if (!savedThemeCols.includes('is_autosave')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN is_autosave INTEGER NOT NULL DEFAULT 0`);
  }
  if (!savedThemeCols.includes('updated_at')) {
    db.exec(`ALTER TABLE saved_themes ADD COLUMN updated_at TEXT`);
  }

  const commCols = (db.prepare(`PRAGMA table_info(communities)`).all() as { name: string }[]).map((c) => c.name);
  if (!commCols.includes('template')) {
    db.exec(`ALTER TABLE communities ADD COLUMN template TEXT NOT NULL DEFAULT 'community'`);
  }
  if (!commCols.includes('theme_color')) {
    db.exec(`ALTER TABLE communities ADD COLUMN theme_color TEXT NOT NULL DEFAULT '#3B82F6'`);
  }
  if (!commCols.includes('visibility')) {
    db.exec(`ALTER TABLE communities ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'`);
    db.exec(`UPDATE communities SET visibility = CASE WHEN is_discoverable = 1 THEN 'public' ELSE 'private' END`);
  }

  const assetCols = (db.prepare(`PRAGMA table_info(custom_assets)`).all() as { name: string }[]).map((c) => c.name);
  if (!assetCols.includes('category')) {
    db.exec(`ALTER TABLE custom_assets ADD COLUMN category TEXT NOT NULL DEFAULT 'general'`);
  }

  const chanCols = (db.prepare(`PRAGMA table_info(channels)`).all() as { name: string }[]).map((c) => c.name);
  if (!chanCols.includes('slowmode_seconds')) {
    db.exec(`ALTER TABLE channels ADD COLUMN slowmode_seconds INTEGER NOT NULL DEFAULT 0`);
  }

  seedDefaults();
}

function seedDefaults() {
  const defaultBadges = [
    { slug: 'founder', name: 'Founder', description: 'Original founder of the RELAY platform.', icon_key: 'crown', color: '#F59E0B', is_protected: 1 },
    { slug: 'developer', name: 'Developer', description: 'Core RELAY systems engineer and builder.', icon_key: 'code', color: '#3B82F6', is_protected: 1 },
    { slug: 'administrator', name: 'Administrator', description: 'Official RELAY platform administrator.', icon_key: 'shield-check', color: '#EF4444', is_protected: 1 },
    { slug: 'verified', name: 'Verified', description: 'Verified authentic account on RELAY.', icon_key: 'badge-check', color: '#10B981', is_protected: 1 },
    { slug: 'moderator', name: 'Moderator', description: 'Authorised community and safety moderator.', icon_key: 'shield', color: '#6366F1', is_protected: 0 },
    { slug: 'early-supporter', name: 'Early Supporter', description: 'Joined RELAY during its foundational era.', icon_key: 'compass', color: '#EC4899', is_protected: 0 },
    { slug: 'community-leader', name: 'Community Leader', description: 'Leads and nurtures thriving communities.', icon_key: 'users', color: '#14B8A6', is_protected: 0 },
    { slug: 'trusted-member', name: 'Trusted Member', description: 'Recognised for helpful and reliable participation.', icon_key: 'award', color: '#8B5CF6', is_protected: 0 },
    { slug: 'active-member', name: 'Active Member', description: 'Regular contributor across RELAY channels.', icon_key: 'zap', color: '#0EA5E9', is_protected: 0 },
    { slug: 'relay-boost', name: 'Relay Boost', description: 'Free personalisation unlocked for every member on RELAY.', icon_key: 'sparkles', color: '#38BDF8', is_protected: 0 },
  ];

  const insertBadge = db.prepare(`
    INSERT OR IGNORE INTO badges (slug, name, description, icon_key, color, is_protected)
    VALUES (@slug, @name, @description, @icon_key, @color, @is_protected)
  `);
  for (const b of defaultBadges) insertBadge.run(b);

  const defaultSettings: Record<string, string> = {
    platform_name: 'RELAY',
    global_announcement: '',
    allow_registration: 'true',
    require_email_verification: 'false',
    max_upload_mb: '8',
    rate_limit_msgs_per_min: '40',
  };
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(defaultSettings)) insertSetting.run(k, v);

  // Seed default Relay Boost assets (custom emojis, stickers, 9-category soundboard presets)
  const assetCount = (db.prepare(`SELECT COUNT(*) as c FROM custom_assets WHERE owner_id IS NULL`).get() as { c: number }).c;
  if (assetCount === 0) {
    const defaultAssets = [
      { type: 'emoji', name: 'Wave Pulse', shortcode: ':wave_pulse:', asset_url: '👋', category: 'emoji', is_animated: 1 },
      { type: 'emoji', name: 'Relay Signal', shortcode: ':relay_signal:', asset_url: '📡', category: 'emoji', is_animated: 1 },
      { type: 'emoji', name: 'Orbit Core', shortcode: ':orbit_core:', asset_url: '🪐', category: 'emoji', is_animated: 1 },
      { type: 'emoji', name: 'Cobalt Spark', shortcode: ':cobalt_spark:', asset_url: '⚡', category: 'emoji', is_animated: 1 },
      { type: 'emoji', name: 'Verified Seal', shortcode: ':verified_seal:', asset_url: '✅', category: 'emoji', is_animated: 0 },
      { type: 'emoji', name: 'Global Globe', shortcode: ':global_globe:', asset_url: '🌍', category: 'emoji', is_animated: 1 },
      { type: 'sticker', name: 'Signal Online', shortcode: 'sticker:signal_online', asset_url: 'SIGNAL ONLINE · READY TO CONNECT', category: 'sticker', is_animated: 1 },
      { type: 'sticker', name: 'Timezone Sync', shortcode: 'sticker:tz_sync', asset_url: 'ACROSS TIMEZONES · ZERO BORDERS', category: 'sticker', is_animated: 1 },
      { type: 'sticker', name: 'Audio Live', shortcode: 'sticker:audio_live', asset_url: 'VOICE ROOM ACTIVE · CRYSTAL CLEAR', category: 'sticker', is_animated: 1 },
      { type: 'sticker', name: 'Boost Unlocked', shortcode: 'sticker:boost_free', asset_url: 'RELAY BOOST · ALWAYS FREE', category: 'sticker', is_animated: 1 },
    ];
    const insertAsset = db.prepare(`
      INSERT INTO custom_assets (owner_id, community_id, type, name, shortcode, asset_url, category, is_animated)
      VALUES (NULL, NULL, @type, @name, @shortcode, @asset_url, @category, @is_animated)
    `);
    for (const a of defaultAssets) insertAsset.run(a);
  }

  // Ensure all 9 soundboard categories exist cleanly even on upgraded databases
  const soundPresets = [
    { name: 'Chime Ping', shortcode: 'sound:chime', asset_url: 'synth:chime', category: 'UI & Chimes' },
    { name: 'Subtle Radar', shortcode: 'sound:radar', asset_url: 'synth:radar', category: 'UI & Chimes' },
    { name: 'Affirmation Bell', shortcode: 'sound:bell', asset_url: 'synth:bell', category: 'UI & Chimes' },
    { name: 'Warm Applause', shortcode: 'sound:applause', asset_url: 'synth:applause', category: 'Reactions' },
    { name: 'Bright Wow', shortcode: 'sound:wow', asset_url: 'synth:wow', category: 'Reactions' },
    { name: 'Rimshot Drum', shortcode: 'sound:rimshot', asset_url: 'synth:rimshot', category: 'Comedy' },
    { name: 'Spring Boing', shortcode: 'sound:boing', asset_url: 'synth:boing', category: 'Comedy' },
    { name: 'Level Up', shortcode: 'sound:levelup', asset_url: 'synth:levelup', category: 'Gaming' },
    { name: 'Arcade Coin', shortcode: 'sound:coin', asset_url: 'synth:coin', category: 'Gaming' },
    { name: 'Stadium Horn', shortcode: 'sound:airhorn', asset_url: 'synth:airhorn', category: 'Alert & Horns' },
    { name: 'Pulse Alert', shortcode: 'sound:siren', asset_url: 'synth:siren', category: 'Alert & Horns' },
    { name: 'Warm Chord', shortcode: 'sound:chord', asset_url: 'synth:chord', category: 'Musical' },
    { name: 'Piano Riff', shortcode: 'sound:piano', asset_url: 'synth:piano', category: 'Musical' },
    { name: 'Laser Zap', shortcode: 'sound:laser', asset_url: 'synth:laser', category: 'Sci-Fi & Synth' },
    { name: 'Hyper Warp', shortcode: 'sound:warp', asset_url: 'synth:warp', category: 'Sci-Fi & Synth' },
    { name: 'Victory Fanfare', shortcode: 'sound:fanfare', asset_url: 'synth:fanfare', category: 'Celebration' },
    { name: 'Confetti Pop', shortcode: 'sound:confetti', asset_url: 'synth:confetti', category: 'Celebration' },
    { name: 'Soft Rain', shortcode: 'sound:rain', asset_url: 'synth:rain', category: 'Ambient' },
    { name: 'Night Breeze', shortcode: 'sound:wind', asset_url: 'synth:wind', category: 'Ambient' },
  ];
  for (const sp of soundPresets) {
    const existing = db.prepare(`SELECT id, category FROM custom_assets WHERE owner_id IS NULL AND shortcode = ?`).get(sp.shortcode) as { id: number; category: string } | undefined;
    if (!existing) {
      db.prepare(`
        INSERT INTO custom_assets (owner_id, community_id, type, name, shortcode, asset_url, category, is_animated)
        VALUES (NULL, NULL, 'sound', ?, ?, ?, ?, 0)
      `).run(sp.name, sp.shortcode, sp.asset_url, sp.category);
    } else if (!existing.category || existing.category === 'general') {
      db.prepare(`UPDATE custom_assets SET category = ? WHERE id = ?`).run(sp.category, existing.id);
    }
  }

  // Seed default discoverable starter communities if none exist yet
  const communityCount = (db.prepare(`SELECT COUNT(*) as c FROM communities`).get() as { c: number }).c;
  if (communityCount === 0) {
    const c1 = db.prepare(`
      INSERT INTO communities (name, description, icon_url, banner_url, owner_id, welcome_message, rules, is_discoverable, invite_code)
      VALUES (?, ?, ?, ?, NULL, ?, ?, 1, ?)
    `).run(
      'Relay Commons',
      'Official global square for connecting across timezones, sharing feedback, and testing real-time voice rooms.',
      '/src/assets/images/relay_community_emblem_1795682020301.jpg',
      '/src/assets/images/relay_hero_banner_1795682018504.jpg',
      'Welcome to Relay Commons. Say hello from wherever you are in the world.',
      '1. Respect members across all cultures and timezones.\n2. Keep discussions constructive.\n3. No spam or unsolicited promotions.',
      'relay-commons'
    ).lastInsertRowid as number;

    const cat1Text = db.prepare(`INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)`).run(c1, 'Text Channels', 0).lastInsertRowid as number;
    const cat1Voice = db.prepare(`INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)`).run(c1, 'Voice Rooms', 1).lastInsertRowid as number;

    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c1, cat1Text, 'announcements', 'Platform updates and international community highlights', 'announcement', 0
    );
    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c1, cat1Text, 'general', 'Open conversation for members across the globe', 'text', 1
    );
    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c1, cat1Text, 'international-lounge', 'Share your local time, language, and connect globally', 'text', 2
    );
    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c1, cat1Voice, 'Global Voice Stage', 'Drop-in real-time WebRTC audio lounge', 'voice', 0
    );

    db.prepare(`
      INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(c1, 'Member', '#94A3B8', 0, JSON.stringify({
      manage_channels: false, manage_roles: false, kick_members: false,
      pin_messages: false, send_messages: true, manage_messages: false, connect_voice: true
    }), 1);

    db.prepare(`
      INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(c1, 'Community Steward', '#3B82F6', 10, JSON.stringify({
      manage_channels: true, manage_roles: false, kick_members: true,
      pin_messages: true, send_messages: true, manage_messages: true, connect_voice: true
    }), 0);

    // Second starter community
    const c2 = db.prepare(`
      INSERT INTO communities (name, description, icon_url, banner_url, owner_id, welcome_message, rules, is_discoverable, invite_code)
      VALUES (?, ?, ?, ?, NULL, ?, ?, 1, ?)
    `).run(
      'Design & Systems',
      'Architecture, typography, audio engineering, and open-source builders collaborating worldwide.',
      '',
      '/src/assets/images/relay_banner_horizon_1795682020091.jpg',
      'Welcome to Design & Systems. Share what you are building today.',
      '1. Share constructive critiques.\n2. Credit collaborators.\n3. Keep channels organized.',
      'design-systems'
    ).lastInsertRowid as number;

    const cat2Text = db.prepare(`INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)`).run(c2, 'Workshops', 0).lastInsertRowid as number;
    const cat2Voice = db.prepare(`INSERT INTO community_categories (community_id, name, position) VALUES (?, ?, ?)`).run(c2, 'Studio Audio', 1).lastInsertRowid as number;

    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c2, cat2Text, 'showcase', 'Post UI builds, screenshots, and prototypes', 'text', 0
    );
    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c2, cat2Text, 'engineering', 'Backend, WebSockets, SQLite, and WebRTC discussions', 'text', 1
    );
    db.prepare(`INSERT INTO channels (community_id, category_id, name, topic, type, position) VALUES (?, ?, ?, ?, ?, ?)`).run(
      c2, cat2Voice, 'Co-working Audio', 'Quiet voice room for live collaboration', 'voice', 0
    );

    db.prepare(`
      INSERT INTO community_roles (community_id, name, color, position, permissions_json, is_default)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(c2, 'Builder', '#10B981', 0, JSON.stringify({
      manage_channels: false, manage_roles: false, kick_members: false,
      pin_messages: false, send_messages: true, manage_messages: false, connect_voice: true
    }), 1);
  } else {
    db.prepare(
      `UPDATE channels SET topic = 'Open conversation for members across the globe' WHERE topic LIKE '%Nairobi%'`
    ).run();
  }
}
