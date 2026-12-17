import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.ts';
import { AppError } from '../utils/errors.ts';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const correlationId = req.correlationId || 'unknown';

  if (err instanceof ZodError) {
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
        correlationId,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error('Application error', { code: err.code, message: err.message }, correlationId);
    }
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.exposeDetails && err.details !== undefined ? { details: err.details } : {}),
        correlationId,
      },
    });
    return;
  }

  // Handle PostgreSQL constraint errors safely without leaking table/column details
  const pgErr = err as { code?: string; message?: string };
  if (pgErr?.code === '23505') {
    res.status(409).json({
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'A resource with these unique attributes already exists',
        correlationId,
      },
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(400).json({
      error: {
        code: 'INVALID_REFERENCE',
        message: 'Referenced resource does not exist',
        correlationId,
      },
    });
    return;
  }

  logger.error('Unhandled server error', {
    message: err instanceof Error ? err.message : String(err),
  }, correlationId);

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred',
      correlationId,
    },
  });
}
