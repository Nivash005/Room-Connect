import { Job, Queue, Worker } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { query } from '../database/pool';
import { deleteLiveKitRoom } from '../services/livekit';
import { clearRoomRedisKeys, createRedisClient, revokeRoomTokens } from '../services/redis';
import { deleteS3Objects } from '../services/s3';

export interface RoomCleanupPayload {
  roomId: string;
  storageKeys: string[];
}

const CLEANUP_QUEUE_NAME = 'room-cleanup';

let cleanupQueue: Queue<RoomCleanupPayload> | null = null;
let cleanupWorker: Worker<RoomCleanupPayload> | null = null;

export function getCleanupQueue(): Queue<RoomCleanupPayload> {
  if (!cleanupQueue) {
    cleanupQueue = new Queue<RoomCleanupPayload>(CLEANUP_QUEUE_NAME, {
      connection: createRedisClient(),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 3000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    });
  }
  return cleanupQueue;
}

/**
 * Idempotent room cleanup processor:
 * 1. Marks cleanup_jobs as IN_PROGRESS
 * 2. Revokes room tokens in Redis
 * 3. Deletes LiveKit room and disconnects any remaining media sessions
 * 4. Deletes all S3 objects uploaded in the room
 * 5. Clears Redis presence/typing/socket keys
 * 6. Deletes the room row in PostgreSQL (ON DELETE CASCADE removes participants, messages, reactions, files, join_requests, room_events, room_bans)
 * 7. Marks cleanup_jobs as COMPLETED
 */
export async function executeRoomCleanup(payload: RoomCleanupPayload): Promise<void> {
  const { roomId, storageKeys } = payload;

  await query(
    `INSERT INTO cleanup_jobs (room_id, status, attempts, storage_keys)
     VALUES ($1, 'IN_PROGRESS', 1, $2::jsonb)
     ON CONFLICT (room_id) DO UPDATE
     SET status = 'IN_PROGRESS',
         attempts = cleanup_jobs.attempts + 1`,
    [roomId, JSON.stringify(storageKeys)]
  );

  try {
    // 1. Revoke all session tokens for this room
    await revokeRoomTokens(roomId);

    // 2. Disconnect LiveKit media sessions
    await deleteLiveKitRoom(roomId);

    // 3. Delete S3 objects (idempotent in S3)
    if (storageKeys.length > 0) {
      await deleteS3Objects(storageKeys);
    }

    // 4. Clear ephemeral Redis state
    await clearRoomRedisKeys(roomId);

    // 5. Delete room record (cascades to all room-scoped tables)
    await query('DELETE FROM rooms WHERE id = $1', [roomId]);

    // 6. Record completion
    await query(
      `UPDATE cleanup_jobs
       SET status = 'COMPLETED', last_error = NULL, completed_at = NOW()
       WHERE room_id = $1`,
      [roomId]
    );

    logger.info({ roomId, deletedObjects: storageKeys.length }, 'Room cleanup completed');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await query(
      `UPDATE cleanup_jobs
       SET status = 'FAILED', last_error = $2
       WHERE room_id = $1`,
      [roomId, message]
    );
    logger.error({ err, roomId }, 'Room cleanup failed; will retry if attempts remain');
    throw err;
  }
}

export async function enqueueRoomCleanup(
  roomId: string,
  storageKeys: string[]
): Promise<void> {
  await query(
    `INSERT INTO cleanup_jobs (room_id, status, storage_keys)
     VALUES ($1, 'PENDING', $2::jsonb)
     ON CONFLICT (room_id) DO NOTHING`,
    [roomId, JSON.stringify(storageKeys)]
  );

  if (env.NODE_ENV === 'test') {
    // In unit/integration tests without a separate worker process, run inline
    await executeRoomCleanup({ roomId, storageKeys });
    return;
  }

  const queue = getCleanupQueue();
  await queue.add(
    'cleanup-room',
    { roomId, storageKeys },
    { jobId: `cleanup-${roomId}` } // Deduplicates duplicate cleanup requests
  );
}

export function startCleanupWorker(): Worker<RoomCleanupPayload> {
  if (cleanupWorker) return cleanupWorker;

  cleanupWorker = new Worker<RoomCleanupPayload>(
    CLEANUP_QUEUE_NAME,
    async (job: Job<RoomCleanupPayload>) => {
      await executeRoomCleanup(job.data);
    },
    {
      connection: createRedisClient(),
      concurrency: 5,
    }
  );

  cleanupWorker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, roomId: job?.data.roomId, err },
      'Cleanup worker job failed'
    );
  });

  return cleanupWorker;
}

export async function stopCleanupWorker(): Promise<void> {
  if (cleanupWorker) {
    await cleanupWorker.close();
    cleanupWorker = null;
  }
  if (cleanupQueue) {
    await cleanupQueue.close();
    cleanupQueue = null;
  }
}
