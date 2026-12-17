import fs from 'fs';
import path from 'path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { env } from './server/src/config/env.ts';
import { logger } from './server/src/config/logger.ts';
import { closePool, isDatabaseConfigured } from './server/src/database/pool.ts';
import { runMigrations } from './server/src/database/migrator.ts';
import { closeRedis } from './server/src/integrations/redis.ts';
import { monitoringWorker } from './server/src/jobs/monitoringWorker.ts';
import { createApp } from './server/src/app.ts';

async function bootstrap() {
  const app = createApp();

  if (isDatabaseConfigured()) {
    try {
      const migrationResult = await runMigrations();
      logger.info('Database migrations verified', migrationResult);
    } catch (err) {
      logger.error('Failed to run startup migrations', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } else {
    logger.warn('DATABASE_URL is not configured; database-backed endpoints will return 503 until configured');
  }

  if (env.isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(env.port, '0.0.0.0', () => {
    logger.info('Reliant AI server listening', {
      port: env.port,
      nodeEnv: env.nodeEnv,
      appUrl: env.appUrl,
    });
    if (isDatabaseConfigured()) {
      monitoringWorker.start();
    }
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}; beginning graceful shutdown`);
    await monitoringWorker.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedis();
    await closePool();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection caught by server safety boundary', {
      error: reason instanceof Error ? reason.message : String(reason),
    });
  });
}

void bootstrap();
