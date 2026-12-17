import { logger } from './config/logger.ts';
import { closePool, isDatabaseConfigured } from './database/pool.ts';
import { runMigrations } from './database/migrator.ts';
import { closeRedis } from './integrations/redis.ts';
import { monitoringWorker } from './jobs/monitoringWorker.ts';

async function startWorkerProcess() {
  if (!isDatabaseConfigured()) {
    logger.error('Cannot start standalone worker: DATABASE_URL is not configured');
    process.exit(1);
  }

  await runMigrations();
  monitoringWorker.start();
  logger.info('Standalone Reliant AI monitoring worker running');

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}; shutting down worker`);
    await monitoringWorker.stop();
    await closeRedis();
    await closePool();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void startWorkerProcess();
