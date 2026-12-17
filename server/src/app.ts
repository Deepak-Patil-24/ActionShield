import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.ts';
import { correlationIdMiddleware } from './middleware/correlationId.ts';
import { errorHandler } from './middleware/errorHandler.ts';
import { createV1Router } from './routes/v1.ts';
import { actionshieldRouter } from './routes/actionshield.ts';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  const allowedOrigins = new Set<string>([env.appUrl, ...env.corsAllowedOrigins]);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin) || (!env.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} is not allowed by CORS policy`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Organization-Id',
        'X-Correlation-ID',
        'X-Requested-With',
        'Idempotency-Key',
        'X-Reliant-Signature',
        'X-Reliant-Timestamp',
        'X-Reliant-Delivery',
      ],
    })
  );

  app.use(correlationIdMiddleware);
  app.use(cookieParser());

  // Preserve raw body for HMAC webhook verification while enforcing strict 1MB JSON limit
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Versioned REST API
  app.use('/api/v1/actionshield', actionshieldRouter);
  app.use('/api/v1', createV1Router());

  // Return structured 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'API endpoint not found',
      },
    });
  });

  app.use(errorHandler);
  return app;
}
