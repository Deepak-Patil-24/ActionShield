import { query } from '../database/pool.ts';
import { logger } from '../config/logger.ts';

export async function enqueueJob(input: {
  organizationId?: string | null;
  jobType: string;
  payload: Record<string, unknown>;
  idempotencyKey?: string;
  maxAttempts?: number;
  runAfter?: Date;
}) {
  const res = await query(
    `INSERT INTO background_jobs (organization_id, job_type, payload, idempotency_key, max_attempts, run_after)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6)
     ON CONFLICT (job_type, idempotency_key) WHERE idempotency_key IS NOT NULL AND status IN ('queued', 'running')
     DO NOTHING
     RETURNING *`,
    [
      input.organizationId || null,
      input.jobType,
      JSON.stringify(input.payload),
      input.idempotencyKey || null,
      input.maxAttempts ?? 3,
      input.runAfter ?? new Date(),
    ]
  );
  return res.rows[0] || null;
}

export async function claimNextJobs(workerId: string, limit: number) {
  const res = await query<{
    id: string;
    organization_id: string | null;
    job_type: string;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }>(
    `WITH due AS (
      SELECT id FROM background_jobs
      WHERE (status = 'queued' AND run_after <= NOW())
         OR (status = 'running' AND locked_until < NOW())
      ORDER BY run_after ASC
      LIMIT $2
      FOR UPDATE SKIP LOCKED
    )
    UPDATE background_jobs bj
    SET status = 'running',
        locked_by = $1,
        locked_until = NOW() + INTERVAL '2 minutes',
        attempts = bj.attempts + 1,
        updated_at = NOW()
    FROM due
    WHERE bj.id = due.id
    RETURNING bj.id, bj.organization_id, bj.job_type, bj.payload, bj.attempts, bj.max_attempts`,
    [workerId, limit]
  );
  return res.rows;
}

export async function markJobSucceeded(jobId: string) {
  await query(
    `UPDATE background_jobs
     SET status = 'succeeded', locked_by = NULL, locked_until = NULL, finished_at = NOW(), updated_at = NOW()
     WHERE id = $1`,
    [jobId]
  );
}

export async function markJobFailed(jobId: string, attempts: number, maxAttempts: number, errorMessage: string) {
  const isDead = attempts >= maxAttempts;
  const backoffSeconds = Math.min(300, Math.pow(2, attempts) * 10);
  await query(
    `UPDATE background_jobs
     SET status = $1,
         last_error = $2,
         locked_by = NULL,
         locked_until = NULL,
         run_after = CASE WHEN $1 = 'queued' THEN NOW() + ($3 || ' seconds')::interval ELSE run_after END,
         finished_at = CASE WHEN $1 = 'dead_letter' THEN NOW() ELSE NULL END,
         updated_at = NOW()
     WHERE id = $4`,
    [isDead ? 'dead_letter' : 'queued', errorMessage.slice(0, 2000), String(backoffSeconds), jobId]
  );
  if (isDead) {
    logger.error('Background job moved to dead_letter', { jobId, errorMessage });
  }
}

export async function getQueueHealth() {
  const res = await query<{ status: string; count: string }>(
    'SELECT status, COUNT(*)::text AS count FROM background_jobs GROUP BY status'
  );
  const counts: Record<string, number> = {
    queued: 0,
    running: 0,
    succeeded: 0,
    failed: 0,
    dead_letter: 0,
  };
  for (const row of res.rows) {
    counts[row.status] = Number.parseInt(row.count, 10);
  }
  return counts;
}
