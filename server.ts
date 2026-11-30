import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db.ts';
import { realtimeHub } from './server/ws.ts';
import authRoutes from './server/routes/auth.ts';
import socialRoutes from './server/routes/social.ts';
import messagesRoutes from './server/routes/messages.ts';
import communitiesRoutes from './server/routes/communities.ts';
import moderationRoutes from './server/routes/moderation.ts';
import ownerRoutes from './server/routes/owner.ts';
import assetsRoutes from './server/routes/assets.ts';

async function startServer() {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);

  // Explicit allowlisted CORS support for decoupled frontend deployments (e.g. GitHub Pages -> API server)
  const allowedOrigins = new Set<string>();
  for (const raw of (process.env.CORS_ORIGIN || process.env.ALLOWED_ORIGINS || '').split(',')) {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (trimmed) allowedOrigins.add(trimmed);
  }
  if (process.env.APP_URL) {
    try {
      allowedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {}
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api', socialRoutes);
  app.use('/api', messagesRoutes);
  app.use('/api', communitiesRoutes);
  app.use('/api', moderationRoutes);
  app.use('/api', ownerRoutes);
  app.use('/api', assetsRoutes);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'RELAY' });
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const server = http.createServer(app);
  realtimeHub.attach(server);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RELAY server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RELAY server:', err);
  process.exit(1);
});
