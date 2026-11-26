import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { db, uploadsDir } from '../db.ts';
import {
  AuthenticatedRequest,
  isValidSafeUrl,
  requireActiveAccount,
  requireAuth,
  validateUploadedImageMagicBytes,
} from '../auth.ts';
import { realtimeHub } from '../ws.ts';

const router = Router();

const ALLOWED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.pdf', '.txt', '.mp3', '.wav', '.ogg', '.webm']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif']);
const ALLOWED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'application/pdf',
  'text/plain',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'video/webm',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext) || !ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new Error('Unsupported file type. Allowed: PNG, JPG, JPEG, WEBP, GIF, AVIF, PDF, TXT, MP3, WAV, OGG, WEBM.'));
    }
    cb(null, true);
  },
});

router.post('/upload', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Upload failed.' });
    }
    if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });

    const maxMbRow = db.prepare(`SELECT value FROM platform_settings WHERE key = 'max_upload_mb'`).get() as { value: string } | undefined;
    const maxBytes = (Number(maxMbRow?.value || 8) || 8) * 1024 * 1024;
    if (req.file.size > maxBytes) {
      try { fs.unlinkSync(req.file.path); } catch {}
      return res.status(400).json({ error: `File exceeds platform limit (${Math.round(maxBytes / 1048576)}MB).` });
    }

    const ext = path.extname(req.file.filename).toLowerCase();
    if (IMAGE_EXTS.has(ext) && !validateUploadedImageMagicBytes(req.file.path, ext)) {
      try { fs.unlinkSync(req.file.path); } catch {}
      return res.status(400).json({ error: 'Uploaded file content does not match a valid image format.' });
    }

    const url = `/api/uploads/${req.file.filename}`;
    const kind = typeof req.body?.kind === 'string' ? req.body.kind.slice(0, 32) : 'general';
    const info = db.prepare(`
      INSERT INTO media_uploads (uploader_id, filename, original_name, mime_type, size_bytes, url, kind)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.authUser!.id,
      req.file.filename,
      req.file.originalname.slice(0, 120),
      req.file.mimetype,
      req.file.size,
      url,
      kind
    );

    res.status(201).json({
      file: {
        id: info.lastInsertRowid,
        name: req.file.originalname.slice(0, 120),
        url,
        mime: req.file.mimetype,
        size: req.file.size,
      },
    });
  });
});

router.get('/uploads/:filename', (req, res) => {
  const safeBase = path.basename(req.params.filename);
  const resolved = path.resolve(uploadsDir, safeBase);
  if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'File not found.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

// Relay Boost Assets (Emojis, Stickers, Soundboard)
router.get('/assets', requireAuth, (_req, res) => {
  const assets = db.prepare(`SELECT * FROM custom_assets ORDER BY owner_id IS NULL DESC, id DESC`).all();
  res.json({ assets });
});

router.post('/assets', requireAuth, requireActiveAccount, (req: AuthenticatedRequest, res) => {
  const { type, name, shortcode, asset_url, is_animated, communityId, category } = req.body || {};
  if (!['emoji', 'sticker', 'sound'].includes(type)) {
    return res.status(400).json({ error: 'Type must be emoji, sticker, or sound.' });
  }
  if (typeof name !== 'string' || !name.trim() || typeof asset_url !== 'string' || !asset_url.trim()) {
    return res.status(400).json({ error: 'Name and asset value are required.' });
  }
  if (asset_url.startsWith('http') && !isValidSafeUrl(asset_url)) {
    return res.status(400).json({ error: 'Invalid asset URL.' });
  }
  const cleanShort = (typeof shortcode === 'string' && shortcode.trim() ? shortcode.trim() : name.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')).slice(0, 32);
  const cleanCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 40) : type;

  const info = db.prepare(`
    INSERT INTO custom_assets (owner_id, community_id, type, name, shortcode, asset_url, category, is_animated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.authUser!.id,
    communityId ? Number(communityId) : null,
    type,
    name.trim().slice(0, 32),
    type === 'emoji' ? `:${cleanShort.replace(/:/g, '')}:` : `${type}:${cleanShort}`,
    asset_url.trim().slice(0, 500),
    cleanCategory,
    is_animated ? 1 : 0
  );
  res.status(201).json({ asset: db.prepare(`SELECT * FROM custom_assets WHERE id = ?`).get(info.lastInsertRowid) });
});

router.delete('/assets/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const asset = db.prepare(`SELECT owner_id FROM custom_assets WHERE id = ?`).get(id) as { owner_id: number | null } | undefined;
  if (!asset) return res.status(404).json({ error: 'Asset not found.' });
  if (asset.owner_id !== req.authUser!.id && req.authUser!.role !== 'owner') {
    return res.status(403).json({ error: 'You can only delete assets you created.' });
  }
  db.prepare(`DELETE FROM custom_assets WHERE id = ?`).run(id);
  res.json({ ok: true });
});

// Soundboard Favorites
router.get('/soundboard/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db.prepare(`SELECT asset_id FROM sound_favorites WHERE user_id = ?`).all(req.authUser!.id) as { asset_id: number }[];
  res.json({ favoriteIds: rows.map((r) => r.asset_id) });
});

router.post('/soundboard/favorites/:assetId', requireAuth, (req: AuthenticatedRequest, res) => {
  const assetId = Number(req.params.assetId);
  if (!Number.isFinite(assetId)) return res.status(400).json({ error: 'Invalid sound ID.' });
  const existing = db.prepare(`SELECT 1 FROM sound_favorites WHERE user_id = ? AND asset_id = ?`).get(req.authUser!.id, assetId);
  if (existing) {
    db.prepare(`DELETE FROM sound_favorites WHERE user_id = ? AND asset_id = ?`).run(req.authUser!.id, assetId);
    return res.json({ favorited: false });
  }
  db.prepare(`INSERT INTO sound_favorites (user_id, asset_id) VALUES (?, ?)`).run(req.authUser!.id, assetId);
  res.json({ favorited: true });
});

// Free GIF & Sticker Discovery Proxy (uses server-side GIPHY_API_KEY if configured; graceful local fallback otherwise)
async function queryGiphy(endpoint: 'gifs' | 'stickers', q: string, offset: number) {
  const apiKey = process.env.GIPHY_API_KEY?.trim();
  if (!apiKey) return null;
  const pathType = q ? 'search' : 'trending';
  const params = new URLSearchParams({
    api_key: apiKey,
    limit: '24',
    offset: String(Math.max(0, offset)),
    rating: 'pg',
    bundle: 'messaging_non_clips',
  });
  if (q) params.set('q', q);
  const resp = await fetch(`https://api.giphy.com/v1/${endpoint}/${pathType}?${params.toString()}`);
  if (!resp.ok) return null;
  const json = (await resp.json()) as any;
  const items = Array.isArray(json?.data)
    ? json.data.map((d: any) => ({
        id: String(d.id),
        title: String(d.title || (endpoint === 'stickers' ? 'Sticker' : 'GIF')),
        previewUrl: d.images?.fixed_width_small?.url || d.images?.fixed_height_small?.url || d.images?.original?.url,
        url: d.images?.fixed_height?.url || d.images?.original?.url,
      })).filter((i: any) => Boolean(i.url))
    : [];
  return items;
}

router.get('/media/gifs', requireAuth, async (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const offset = Number(req.query.offset || 0) || 0;
  try {
    const giphyItems = await queryGiphy('gifs', q, offset);
    const uploadedGifs = db.prepare(`
      SELECT id, original_name, url FROM media_uploads
      WHERE (mime_type = 'image/gif' OR kind = 'gif')
        ${q ? 'AND original_name LIKE ?' : ''}
      ORDER BY id DESC LIMIT 20
    `).all(...(q ? [`%${q}%`] : [])) as { id: number; original_name: string; url: string }[];

    const localItems = uploadedGifs.map((u) => ({
      id: `upload-${u.id}`,
      title: u.original_name,
      previewUrl: u.url,
      url: u.url,
      isLocal: true,
    }));

    return res.json({
      externalProviderConfigured: Boolean(process.env.GIPHY_API_KEY?.trim()),
      items: giphyItems ? [...localItems, ...giphyItems] : localItems,
    });
  } catch {
    return res.json({
      externalProviderConfigured: Boolean(process.env.GIPHY_API_KEY?.trim()),
      items: [],
    });
  }
});

router.get('/media/stickers', requireAuth, async (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const offset = Number(req.query.offset || 0) || 0;
  try {
    const giphyItems = await queryGiphy('stickers', q, offset);
    const customStickers = db.prepare(`
      SELECT id, name, asset_url FROM custom_assets
      WHERE type = 'sticker'
        ${q ? 'AND (name LIKE ? OR asset_url LIKE ?)' : ''}
      ORDER BY id DESC LIMIT 30
    `).all(...(q ? [`%${q}%`, `%${q}%`] : [])) as { id: number; name: string; asset_url: string }[];

    return res.json({
      externalProviderConfigured: Boolean(process.env.GIPHY_API_KEY?.trim()),
      customStickers,
      externalStickers: giphyItems || [],
    });
  } catch {
    return res.json({
      externalProviderConfigured: Boolean(process.env.GIPHY_API_KEY?.trim()),
      customStickers: [],
      externalStickers: [],
    });
  }
});

// Badges catalog (readable by all authenticated users)
router.get('/badges', requireAuth, (_req, res) => {
  const badges = db.prepare(`SELECT * FROM badges ORDER BY is_protected DESC, id ASC`).all();
  res.json({ badges });
});

// Public platform info & global announcement
router.get('/platform-info', (_req, res) => {
  const rows = db.prepare(`SELECT key, value FROM platform_settings`).all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({
    platform_name: settings.platform_name || 'RELAY',
    global_announcement: settings.global_announcement || '',
    voice_rooms: realtimeHub.getAllVoiceRooms(),
  });
});

// Notifications
router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const notifications = db.prepare(`
    SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40
  `).all(req.authUser!.id);
  res.json({ notifications });
});

router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.authUser!.id);
  res.json({ ok: true });
});

export default router;
