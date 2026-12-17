import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { runMigrations } from './database/migrate';
import { pool, query } from './database/pool';
import { closeRoom } from './modules/rooms/rooms.service';
import { redis } from './services/redis';
import { ensureBucketExists } from './services/s3';
import { initSocketIO } from './sockets/io';
import { startCleanupWorker, stopCleanupWorker } from './workers/cleanup.worker';

async function sweepExpiredRooms(): Promise<void> {
  try {
    const res = await query<{ id: string }>(
      `SELECT id FROM rooms
       WHERE status = 'ACTIVE' AND expires_at IS NOT NULL AND expires_at < NOW()`
    );
    for (const row of res.rows) {
      logger.info({ roomId: row.id }, 'Auto-closing expired room');
      await closeRoom(row.id, 'Room expired');
    }
  } catch (err) {
    logger.error({ err }, 'Expired room sweep failed');
  }
}

async function bootstrap() {
  await redis.connect();
  logger.info('Redis connected');

  await runMigrations();
  logger.info('Database migrations up to date');

  await ensureBucketExists();

  startCleanupWorker();
  logger.info('BullMQ cleanup worker started');

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketIO(httpServer);

  const sweepInterval = setInterval(sweepExpiredRooms, 60_000);

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    logger.info({ port: env.PORT, host: '0.0.0.0', env: env.NODE_ENV }, 'ConnectRoom server listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down ConnectRoom server');
    clearInterval(sweepInterval);
    httpServer.close();
    await stopCleanupWorker();
    await redis.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start ConnectRoom server');
  process.exit(1);
});
