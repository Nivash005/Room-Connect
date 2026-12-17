import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { logger } from './config/logger';
import { openApiSpec } from './config/swagger';
import { pool } from './database/pool';
import { errorHandler } from './middleware/errorHandler';
import { globalRateLimiter } from './middleware/rateLimit';
import { approvalsRouter } from './modules/approvals/approvals.routes';
import { filesRouter } from './modules/files/files.routes';
import { livekitRouter } from './modules/livekit/livekit.routes';
import { messagesRouter } from './modules/messages/messages.routes';
import { participantsRouter } from './modules/participants/participants.routes';
import { roomsRouter } from './modules/rooms/rooms.routes';
import { redis } from './services/redis';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());
  const isDevLanOrigin = (origin: string) =>
    env.NODE_ENV === 'development' &&
    /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1]|120)\.\d+\.\d+)(:\d+)?$/i.test(
      origin
    );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (mobile apps, curl, same-origin)
        if (!origin || allowedOrigins.includes(origin) || isDevLanOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed by CORS`));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  app.use(globalRateLimiter);

  // Health checks
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'connectroom-server', timestamp: new Date().toISOString() });
  });

  app.get('/ready', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      await redis.ping();
      res.json({ status: 'ready', postgres: 'ok', redis: 'ok' });
    } catch (err) {
      res.status(503).json({
        status: 'not_ready',
        error: err instanceof Error ? err.message : 'Dependency check failed',
      });
    }
  });

  // OpenAPI Docs
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Mount API routes under both /api/v1 and /api
  const apiRouter = Router();
  apiRouter.use('/rooms', approvalsRouter);
  apiRouter.use('/rooms', roomsRouter);
  apiRouter.use('/rooms', participantsRouter);
  apiRouter.use('/rooms', messagesRouter);
  apiRouter.use('/rooms', livekitRouter);
  apiRouter.use('/files', filesRouter);

  app.use('/api/v1', apiRouter);
  app.use('/api', apiRouter);

  app.use(errorHandler);

  return app;
}
