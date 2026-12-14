import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createApiExpressApp } from './src/serverApp';
import { schedulerService } from './src/services/schedulerService';
import { ScraperQueue } from './src/services/queueService';

async function startServer() {
  const app = createApiExpressApp();

  // Extract port from CLI args (--port 3000) or safe env var (never collide with NGINX_PORT)
  const portArgIndex = process.argv.indexOf('--port');
  const portFromArg =
    portArgIndex !== -1 && process.argv[portArgIndex + 1]
      ? parseInt(process.argv[portArgIndex + 1], 10)
      : null;

  const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : null;
  const nginxPort = process.env.NGINX_PORT ? parseInt(process.env.NGINX_PORT, 10) : null;
  const defaultAppPort = process.env.DEFAULT_APP_PORT
    ? parseInt(process.env.DEFAULT_APP_PORT, 10)
    : 3000;

  const safeEnvPort = envPort && (!nginxPort || envPort !== nginxPort) ? envPort : null;
  const PORT = portFromArg || safeEnvPort || defaultAppPort;

  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

  // Initialize background cron scheduler only on persistent server runtime
  if (!process.env.VERCEL) {
    try {
      await schedulerService.init();
    } catch (schedErr) {
      console.warn('[SchedulerService] Startup init warning:', schedErr);
    }
  }

  // Vite middleware for development vs Static files for production
  const distPath = path.join(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distPath, 'index.html'));
  let viteServer: { close(): Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production' || !hasDist) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Server] Received ${signal}, shutting down background services cleanly...`);
    try {
      schedulerService.stopAll();
    } catch {}
    await ScraperQueue.shutdown().catch(() => {});
    if (viteServer) {
      await viteServer.close().catch(() => {});
    }
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.once('SIGINT', () => void gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => void gracefulShutdown('SIGTERM'));

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`[Server] Listen error on port ${PORT}:`, err.message);
    if (err.code === 'EADDRINUSE') {
      process.exit(1);
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  VITE v6.4.6  ready in 150 ms\n`);
    console.log(`  ➜  Local:   http://localhost:${PORT}/`);
    console.log(`  ➜  Network: http://0.0.0.0:${PORT}/\n`);
  });
}

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception caught:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection caught:', reason);
});

startServer().catch((err) => {
  console.error('Fatal error during server startup:', err);
  process.exit(1);
});
