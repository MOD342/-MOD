import express, { Request, Response, NextFunction } from 'express';
import compression from 'compression';
import dns from 'dns';
import fs from 'fs';
import path from 'path';
import apiRoutes from './api/index';
import {
  getPrivacyPolicyHtml,
  getTermsOfServiceHtml,
  getAccountDeletionHtml,
  getAboutAppHtml,
} from './api/helpers/legalPages';
import { syncSourcesRegistryFromFirestoreRest } from './sources/registry';

// Direct DNS queries through clean resolvers on dedicated hosts (skip in Vercel Lambda VPC)
if (!process.env.VERCEL) {
  try {
    dns.setServers(['94.140.14.14', '94.140.15.15', '1.1.1.1']);
  } catch (dnsErr) {
    console.warn('DNS override skipped:', dnsErr);
  }
}

export function createApiExpressApp(): express.Express {
  const app = express();

  app.use(
    compression({
      threshold: 512,
      filter: (req, res) => {
        if (
          req.path.includes('download-stream') ||
          req.path.includes('play-stream') ||
          req.path.includes('stream-proxy') ||
          req.path.includes('manga/image-proxy') ||
          req.path === '/api/anime/download'
        ) {
          return false;
        }
        return compression.filter(req, res);
      },
    })
  );

  // Actual response latency header
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime();
    const originalWriteHead = res.writeHead.bind(res);
    res.writeHead = function (statusCode: any, ...rest: any[]) {
      if (!res.headersSent) {
        const diff = process.hrtime(start);
        const timeInMs = (diff[0] * 1e3 + diff[1] * 1e-6).toFixed(2);
        try {
          res.setHeader('X-Response-Time', `${timeInMs}ms`);
        } catch {
          // ignore if already closed
        }
      }
      return (originalWriteHead as any)(statusCode, ...rest);
    };
    next();
  });

  // Permissive CORS for Capacitor/Android APK, external hosts, and Vercel previews
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, Cache-Control, Pragma'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    if (req.path.startsWith('/api')) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
    } else {
      next();
    }
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Tiered high-concurrency rate limiter & socket timeout guard for /api (matches Edge Worker tiers)
  type ApiRateTier = 'strict' | 'heavy' | 'general';
  const API_RATE_LIMITS: Record<ApiRateTier, { maxReqs: number; windowMs: number }> = {
    strict: { maxReqs: 20, windowMs: 60_000 },
    heavy: { maxReqs: 60, windowMs: 60_000 },
    general: { maxReqs: 240, windowMs: 60_000 },
  };
  const ipRateWindow = new Map<string, { count: number; resetAt: number }>();

  const classifyApiRateTier = (reqPath: string, method: string): ApiRateTier | null => {
    if (reqPath === '/health' || reqPath === '/system/health') return null;
    if (
      reqPath === '/ai/chat' ||
      reqPath.startsWith('/email/') ||
      reqPath === '/push/register-device' ||
      reqPath === '/push/notify-user'
    ) {
      return 'strict';
    }
    if (
      (method === 'POST' &&
        (reqPath === '/anime/servers' ||
          reqPath === '/anime/extract' ||
          reqPath === '/anime/resolve-download' ||
          reqPath === '/anime/resolve-play' ||
          reqPath === '/anime/translate-synopsis')) ||
      reqPath === '/anime/search' ||
      reqPath === '/manga/search'
    ) {
      return 'heavy';
    }
    return 'general';
  };

  if (!process.env.VERCEL) {
    const gcTimer = setInterval(() => {
      const now = Date.now();
      for (const [ip, rec] of ipRateWindow.entries()) {
        if (now > rec.resetAt) ipRateWindow.delete(ip);
      }
    }, 60_000);
    if (typeof (gcTimer as any).unref === 'function') {
      (gcTimer as any).unref();
    }
  }

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const isMediaProxy =
      req.path.includes('download-stream') ||
      req.path.includes('play-stream') ||
      req.path.includes('stream-proxy') ||
      req.path.includes('manga/image-proxy') ||
      req.path === '/anime/download';

    const tier = classifyApiRateTier(req.path, req.method.toUpperCase());
    if (!isMediaProxy && tier) {
      const clientIp =
        String(req.ip || req.headers['x-forwarded-for'] || 'unknown')
          .split(',')[0]
          .trim()
          .slice(0, 80) || 'unknown';
      const now = Date.now();
      const cfg = API_RATE_LIMITS[tier];
      const bucketKey = `${tier}:${clientIp}`;
      let bucket = ipRateWindow.get(bucketKey);
      if (!bucket || now > bucket.resetAt) {
        bucket = { count: 1, resetAt: now + cfg.windowMs };
        if (ipRateWindow.size > 5000) {
          const oldest = ipRateWindow.keys().next().value;
          if (oldest !== undefined) ipRateWindow.delete(oldest);
        }
        ipRateWindow.set(bucketKey, bucket);
      } else {
        bucket.count += 1;
      }

      if (bucket.count > cfg.maxReqs) {
        const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.setHeader('X-RateLimit-Tier', tier);
        res.setHeader('X-RateLimit-Remaining', '0');
        return res.status(429).json({
          success: false,
          tier,
          retryAfterSec,
          message: 'تم تجاوز الحد المؤقت للطلبات، يرجى المحاولة بعد ثوانٍ قليلة.',
        });
      }
      res.setHeader('X-RateLimit-Tier', tier);
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, cfg.maxReqs - bucket.count)));

      const isResolveEndpoint =
        req.path === '/anime/resolve-download' ||
        req.path === '/anime/resolve-play' ||
        req.path === '/anime/servers' ||
        req.path === '/manga/chapters' ||
        req.path === '/manga/pages';

      res.setTimeout(isResolveEndpoint ? 45_000 : 25_000, () => {
        if (!res.headersSent) {
          res.status(504).json({
            success: false,
            message: 'انتهت مهلة معالجة الطلب، يرجى إعادة المحاولة.',
          });
        }
      });
    }

    if (
      !req.path.includes('manga/image-proxy') &&
      !req.path.includes('download-stream') &&
      !req.path.includes('play-stream') &&
      !req.path.includes('stream-proxy')
    ) {
      const q = req.query as Record<string, any>;
      const wantsBypass = q?.bypass === 'true' || q?.refresh === '1' || q?.refresh === 'true';
      const isPublicLongCache =
        req.method === 'GET' &&
        !wantsBypass &&
        req.path !== '/anime/details/random' &&
        (req.path === '/anime/genres' ||
          req.path === '/manga/genres' ||
          req.path.startsWith('/anime/poster/') ||
          req.path.startsWith('/anime/pictures/') ||
          req.path === '/store/seasonal' ||
          req.path === '/anime/season' ||
          req.path === '/anime/schedule' ||
          req.path === '/anime/movies' ||
          req.path === '/anime/top' ||
          req.path.startsWith('/anime/details/') ||
          req.path.startsWith('/manga/details/') ||
          req.path === '/anime/characters' ||
          req.path === '/anime/jikan-schedule');

      const isPublicShortCache =
        req.method === 'GET' &&
        !wantsBypass &&
        (req.path === '/dashboard' ||
          req.path === '/anime/recent' ||
          req.path === '/manga/hub' ||
          req.path === '/manga/recent-chapters' ||
          req.path === '/manga/trending' ||
          req.path === '/manga/latest' ||
          req.path === '/anime/search' ||
          req.path === '/manga/search' ||
          req.path === '/manga/chapters' ||
          req.path === '/manga/pages');

      if (isPublicLongCache) {
        res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=1800');
      } else if (isPublicShortCache) {
        res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
      } else {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    }
    next();
  });

  // Sync dynamic sources registry from Firestore (cached 5m; awaits max 1200ms only on first cold hit)
  let serverSourcesSyncInitialized = false;
  app.use('/api', async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      const syncPromise = syncSourcesRegistryFromFirestoreRest();
      if (!serverSourcesSyncInitialized) {
        serverSourcesSyncInitialized = true;
        await Promise.race([syncPromise, new Promise((r) => setTimeout(r, 1200))]);
      } else {
        void syncPromise.catch(() => {});
      }
    } catch {}
    next();
  });

  app.use('/api', apiRoutes);

  app.get('/manifest.json', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.send({
      name: 'اوتاكو MOD - منصة الأنمي والمانجا',
      short_name: 'اوتاكو MOD',
      description: 'منصة اوتاكو MOD المتكاملة لمتابعة مواسم الأنمي والمانجا والمانهوا والمنافسات اليومية',
      start_url: '/',
      display: 'standalone',
      background_color: '#0a0a0c',
      theme_color: '#FF1744',
      orientation: 'portrait-primary',
      icons: [
        {
          src: '/app_icon.png',
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: '/app_icon.png',
          sizes: '512x512',
          type: 'image/png',
        },
      ],
    });
  });

  app.get('/sw.js', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.send(`
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(cacheNames.map((cache) => caches.delete(cache)));
    }).then(() => self.registration.unregister())
  );
  self.clients.claim();
});
    `);
  });

  app.get('/app_icon.png', (req: Request, res: Response) => {
    const candidates = [
      path.join(process.cwd(), 'src/assets/images/app_icon.png'),
      path.join(process.cwd(), 'public/app_icon.png'),
      path.join(process.cwd(), 'dist/app_icon.png'),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) {
      return res.sendFile(found);
    }
    return res.status(404).end();
  });

  app.get('/notif_badge.png', (req: Request, res: Response) => {
    const candidates = [
      path.join(process.cwd(), 'public/notif_badge.png'),
      path.join(process.cwd(), 'dist/notif_badge.png'),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) {
      return res.sendFile(found);
    }
    return res.status(404).end();
  });

  app.get(['/privacy-policy', '/privacy'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(getPrivacyPolicyHtml());
  });

  app.get(['/terms', '/terms-of-use'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(getTermsOfServiceHtml());
  });

  app.get('/account-deletion', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(getAccountDeletionHtml());
  });

  app.get('/about', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(getAboutAppHtml());
  });

  // Global API error handler
  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    console.error('API Error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: 'حدث خطأ داخلي في الخادم',
        ...(process.env.NODE_ENV !== 'production' ? { error: err.message } : {}),
      });
    } else {
      next(err);
    }
  });

  return app;
}
