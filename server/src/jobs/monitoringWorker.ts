import os from 'os';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { isDatabaseConfigured, query } from '../database/pool.ts';
import { runTargetCheckAndPersist } from '../services/monitoringService.ts';
import { claimNextJobs, markJobFailed, markJobSucceeded } from './queue.ts';

export class MonitoringWorker {
  private readonly workerId = `worker-${os.hostname()}-${process.pid}`;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private activeCount = 0;
  private lastCycleAt: Date | null = null;
  private lastError: string | null = null;
  private processedChecks = 0;

  public start() {
    if (this.running) return;
    if (!env.enableBackgroundWorker) {
      logger.info('Background monitoring worker is disabled via ENABLE_BACKGROUND_WORKER=false');
      return;
    }
    this.running = true;
    logger.info('Starting monitoring worker', {
      workerId: this.workerId,
      pollIntervalMs: env.workerPollIntervalMs,
      concurrency: env.workerConcurrency,
    });

    this.timer = setInterval(() => {
      void this.tick();
    }, env.workerPollIntervalMs);
    // Run an immediate tick shortly after startup
    setTimeout(() => void this.tick(), 1500);
  }

  public async stop() {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    // Wait briefly for in-flight checks to finish
    const deadline = Date.now() + 5000;
    while (this.activeCount > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    logger.info('Monitoring worker stopped', { workerId: this.workerId });
  }

  public getStatus() {
    return {
      workerId: this.workerId,
      running: this.running,
      activeChecks: this.activeCount,
      processedChecks: this.processedChecks,
      lastCycleAt: this.lastCycleAt?.toISOString() || null,
      lastError: this.lastError,
      concurrencyLimit: env.workerConcurrency,
    };
  }

  public async tick() {
    if (!this.running || !isDatabaseConfigured()) return;
    if (this.activeCount >= env.workerConcurrency) return;

    this.lastCycleAt = new Date();
    try {
      const availableSlots = Math.max(1, env.workerConcurrency - this.activeCount);

      // 1. Claim due monitoring schedules (including missed jobs or expired locks)
      const dueSchedules = await query<{
        schedule_id: string;
        target_id: string;
        organization_id: string;
        frequency_seconds: number;
      }>(
        `WITH due AS (
          SELECT ms.id
          FROM monitoring_schedules ms
          JOIN monitored_targets mt ON mt.id = ms.target_id
          WHERE ms.paused = FALSE
            AND mt.enabled = TRUE
            AND mt.deleted_at IS NULL
            AND ms.next_run_at <= NOW()
            AND (ms.backoff_until IS NULL OR ms.backoff_until <= NOW())
            AND (ms.locked_until IS NULL OR ms.locked_until < NOW())
          ORDER BY ms.next_run_at ASC
          LIMIT $2
          FOR UPDATE OF ms SKIP LOCKED
        )
        UPDATE monitoring_schedules ms
        SET locked_by = $1,
            locked_until = NOW() + INTERVAL '2 minutes',
            updated_at = NOW()
        FROM due, monitored_targets mt
        WHERE ms.id = due.id AND mt.id = ms.target_id
        RETURNING ms.id AS schedule_id, ms.target_id, ms.organization_id, mt.frequency_seconds`,
        [this.workerId, availableSlots]
      );

      await Promise.all(
        dueSchedules.rows.map(async (sched) => {
          this.activeCount++;
          try {
            const result = await runTargetCheckAndPersist(sched.organization_id, sched.target_id);
            this.processedChecks++;
            const isFailure = result.check.status === 'failure';
            await query(
              `UPDATE monitoring_schedules SET
                last_run_at = NOW(),
                last_status = $1,
                retry_count = CASE WHEN $2 THEN retry_count + 1 ELSE 0 END,
                next_run_at = NOW() + ($3 || ' seconds')::interval,
                backoff_until = CASE WHEN $2 THEN NOW() + (LEAST(300, POWER(2, LEAST(retry_count + 1, 6)) * 5) || ' seconds')::interval ELSE NULL END,
                locked_by = NULL,
                locked_until = NULL,
                updated_at = NOW()
               WHERE id = $4`,
              [result.check.status, isFailure, String(sched.frequency_seconds), sched.schedule_id]
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logger.warn('Scheduled check execution error', {
              targetId: sched.target_id,
              error: msg,
            });
            await query(
              `UPDATE monitoring_schedules SET
                last_run_at = NOW(),
                last_status = 'error',
                retry_count = retry_count + 1,
                next_run_at = NOW() + ($1 || ' seconds')::interval,
                locked_by = NULL,
                locked_until = NULL,
                updated_at = NOW()
               WHERE id = $2`,
              [String(sched.frequency_seconds), sched.schedule_id]
            ).catch(() => {});
          } finally {
            this.activeCount--;
          }
        })
      );

      // 2. Process queued background jobs (manual checks, async tasks)
      const jobs = await claimNextJobs(this.workerId, 2);
      for (const job of jobs) {
        try {
          if (job.job_type === 'run_target_check' && job.organization_id && typeof job.payload.targetId === 'string') {
            await runTargetCheckAndPersist(job.organization_id, job.payload.targetId);
          }
          await markJobSucceeded(job.id);
        } catch (err) {
          await markJobFailed(
            job.id,
            job.attempts,
            job.max_attempts,
            err instanceof Error ? err.message : String(err)
          );
        }
      }

      this.lastError = null;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      logger.error('Monitoring worker tick failed', { error: this.lastError });
    }
  }
}

export const monitoringWorker = new MonitoringWorker();
