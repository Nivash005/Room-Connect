import { Server as HttpServer } from 'http';
import {
  ClientToServerEvents,
  ParticipantRole,
  ServerToClientEvents,
} from '@connectroom/shared-types';
import {
  editMessageSchema,
  reactionSchema,
  sendMessageSchema,
} from '@connectroom/validation';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server, Socket } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { query } from '../database/pool';
import { SessionTokenPayload, verifySessionToken } from '../modules/auth/token.service';
import * as messagesService from '../modules/messages/messages.service';
import * as roomsService from '../modules/rooms/rooms.service';
import {
  createRedisClient,
  getOnlineParticipantIds,
  isTokenRevoked,
  removeParticipantSocket,
  setParticipantOnline,
  setTyping,
} from '../services/redis';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents> & {
  data: {
    auth?: SessionTokenPayload;
  };
};

let ioInstance: TypedIO | null = null;
const hostGraceTimers = new Map<string, NodeJS.Timeout>();

export function getIO(): TypedIO | null {
  return ioInstance;
}

function clearHostGraceTimer(roomId: string): void {
  const timer = hostGraceTimers.get(roomId);
  if (timer) {
    clearTimeout(timer);
    hostGraceTimers.delete(roomId);
  }
}

function scheduleHostGraceClosure(roomId: string): void {
  clearHostGraceTimer(roomId);
  const delayMs = env.HOST_DISCONNECT_GRACE_SECONDS * 1000;
  const timer = setTimeout(async () => {
    hostGraceTimers.delete(roomId);
    try {
      const onlineIds = await getOnlineParticipantIds(roomId);
      const hostRes = await query<{ id: string }>(
        `SELECT id FROM participants WHERE room_id = $1 AND role = 'HOST' AND status = 'ACTIVE'`,
        [roomId]
      );
      const hostId = hostRes.rows[0]?.id;
      if (hostId && !onlineIds.includes(hostId)) {
        logger.info({ roomId }, 'Host grace period expired; closing room');
        ioInstance?.to(`room:${roomId}`).emit('room:closed', {
          roomId,
          reason: 'Host disconnected and grace period expired',
        });
        ioInstance?.in(`room:${roomId}`).disconnectSockets(true);
        await roomsService.closeRoom(roomId, 'Host disconnect grace period expired');
      }
    } catch (err) {
      logger.error({ err, roomId }, 'Failed to execute host grace closure');
    }
  }, delayMs);

  hostGraceTimers.set(roomId, timer);
}

export function initSocketIO(httpServer: HttpServer): TypedIO {
  const allowedOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());

  const io: TypedIO = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          (env.NODE_ENV === 'development' &&
            /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1]|120)\.\d+\.\d+)(:\d+)?$/i.test(
              origin
            ))
        ) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed`));
        }
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 20000,
    pingTimeout: 20000,
  });

  if (env.NODE_ENV !== 'test') {
    const pubClient = createRedisClient();
    const subClient = createRedisClient();
    Promise.all([pubClient.connect(), subClient.connect()])
      .then(() => {
        io.adapter(createAdapter(pubClient, subClient));
        logger.info('Socket.IO Redis adapter connected');
      })
      .catch((err) => {
        logger.warn({ err }, 'Socket.IO Redis adapter failed; falling back to in-memory');
      });
  }

  // Authenticate every socket handshake
  io.use(async (socket: TypedSocket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('UNAUTHORIZED: Missing token'));
      }

      const payload = verifySessionToken(token);
      if (await isTokenRevoked(payload.jti, payload.roomId)) {
        return next(new Error('UNAUTHORIZED: Token revoked'));
      }

      if (payload.role === 'HOST' || payload.role === 'PARTICIPANT') {
        const check = await query<{ room_status: string; p_status: string }>(
          `SELECT r.status AS room_status, p.status AS p_status
           FROM rooms r
           JOIN participants p ON p.room_id = r.id
           WHERE r.id = $1 AND p.id = $2`,
          [payload.roomId, payload.sub]
        );
        const row = check.rows[0];
        if (!row || row.room_status !== 'ACTIVE' || row.p_status !== 'ACTIVE') {
          return next(new Error('UNAUTHORIZED: Room closed or participant inactive'));
        }
      }

      socket.data.auth = payload;
      next();
    } catch {
      next(new Error('UNAUTHORIZED: Invalid token'));
    }
  });

  io.on('connection', (socket: TypedSocket) => {
    const auth = socket.data.auth!;

    // Pending users only join their personal pending channel
    if (auth.role === 'PENDING') {
      socket.join(`pending:${auth.sub}`);
      return;
    }

    const roomId = auth.roomId;
    const participantId = auth.sub;
    const role = auth.role as ParticipantRole;

    socket.on('room:join', async (payload, callback) => {
      try {
        if (payload.roomId !== roomId) {
          callback?.({ ok: false, error: 'Room mismatch' });
          return;
        }

        await socket.join(`room:${roomId}`);
        await socket.join(`participant:${participantId}`);
        if (role === 'HOST') {
          await socket.join(`room:${roomId}:host`);
          clearHostGraceTimer(roomId);
        }

        await setParticipantOnline(roomId, participantId, socket.id);

        const [room, participants, onlineIds] = await Promise.all([
          roomsService.getRoomSummaryById(roomId),
          roomsService.getActiveParticipants(roomId),
          getOnlineParticipantIds(roomId),
        ]);

        const self = participants.find((p) => p.id === participantId);
        if (!self || room.status !== 'ACTIVE') {
          callback?.({ ok: false, error: 'Room is not active' });
          return;
        }

        socket.emit('room:joined', {
          room,
          participant: self,
          participants,
          onlineIds,
        });

        socket.to(`room:${roomId}`).emit('participant:presence', {
          participantId,
          isOnline: true,
        });

        callback?.({ ok: true });
      } catch (err) {
        logger.error({ err, roomId, participantId }, 'room:join failed');
        callback?.({ ok: false, error: 'Failed to join room' });
      }
    });

    socket.on('message:send', async (payload, callback) => {
      try {
        if (payload.roomId !== roomId) {
          callback?.({ ok: false, error: 'Forbidden' });
          return;
        }
        const parsed = sendMessageSchema.parse(payload);
        const message = await messagesService.createMessage({
          roomId,
          senderId: participantId,
          content: parsed.content,
          messageType: parsed.messageType,
          replyToId: parsed.replyToId,
        });

        io.to(`room:${roomId}`).emit('message:new', message);
        callback?.({ ok: true, message });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to send message';
        callback?.({ ok: false, error: msg });
      }
    });

    socket.on('message:edit', async (payload, callback) => {
      try {
        if (payload.roomId !== roomId) {
          callback?.({ ok: false, error: 'Forbidden' });
          return;
        }
        const parsed = editMessageSchema.parse({ content: payload.content });
        const updated = await messagesService.editMessage({
          roomId,
          messageId: payload.messageId,
          actorId: participantId,
          content: parsed.content,
        });
        io.to(`room:${roomId}`).emit('message:updated', updated);
        callback?.({ ok: true });
      } catch (err) {
        callback?.({ ok: false, error: err instanceof Error ? err.message : 'Failed' });
      }
    });

    socket.on('message:delete', async (payload, callback) => {
      try {
        if (payload.roomId !== roomId) {
          callback?.({ ok: false, error: 'Forbidden' });
          return;
        }
        await messagesService.deleteMessage({
          roomId,
          messageId: payload.messageId,
          actorId: participantId,
          actorRole: role,
        });
        io.to(`room:${roomId}`).emit('message:deleted', {
          messageId: payload.messageId,
          roomId,
        });
        callback?.({ ok: true });
      } catch (err) {
        callback?.({ ok: false, error: err instanceof Error ? err.message : 'Failed' });
      }
    });

    socket.on('message:react', async (payload, callback) => {
      try {
        if (payload.roomId !== roomId) {
          callback?.({ ok: false, error: 'Forbidden' });
          return;
        }
        const parsed = reactionSchema.parse({ emoji: payload.emoji });
        const reactions = await messagesService.toggleReaction({
          roomId,
          messageId: payload.messageId,
          participantId,
          emoji: parsed.emoji,
        });
        io.to(`room:${roomId}`).emit('message:reaction', {
          messageId: payload.messageId,
          reactions,
        });
        callback?.({ ok: true });
      } catch (err) {
        callback?.({ ok: false, error: err instanceof Error ? err.message : 'Failed' });
      }
    });

    socket.on('typing:start', async (payload) => {
      if (payload.roomId !== roomId) return;
      const typingParticipants = await setTyping(
        roomId,
        participantId,
        auth.displayName,
        true
      );
      socket.to(`room:${roomId}`).emit('typing:update', { roomId, typingParticipants });
    });

    socket.on('typing:stop', async (payload) => {
      if (payload.roomId !== roomId) return;
      const typingParticipants = await setTyping(
        roomId,
        participantId,
        auth.displayName,
        false
      );
      socket.to(`room:${roomId}`).emit('typing:update', { roomId, typingParticipants });
    });

    socket.on('participant:raise_hand', async (payload) => {
      if (payload.roomId !== roomId) return;
      const res = await query<roomsService.ParticipantRow>(
        `UPDATE participants SET is_hand_raised = $3
         WHERE id = $1 AND room_id = $2 AND status = 'ACTIVE'
         RETURNING *`,
        [participantId, roomId, Boolean(payload.raised)]
      );
      if (res.rows[0]) {
        const dto = roomsService.mapParticipantRow(res.rows[0], new Set([participantId]));
        io.to(`room:${roomId}`).emit('participant:updated', dto);
      }
    });

    socket.on('room:leave', async (payload) => {
      if (payload.roomId !== roomId) return;
      socket.leave(`room:${roomId}`);
      await removeParticipantSocket(roomId, participantId, socket.id);
    });

    socket.on('disconnect', async () => {
      try {
        const nowOffline = await removeParticipantSocket(roomId, participantId, socket.id);
        if (nowOffline) {
          await query('UPDATE participants SET last_seen_at = NOW() WHERE id = $1', [
            participantId,
          ]);
          io.to(`room:${roomId}`).emit('participant:presence', {
            participantId,
            isOnline: false,
          });
          if (role === 'HOST') {
            scheduleHostGraceClosure(roomId);
          }
        }
      } catch (err) {
        logger.error({ err, roomId, participantId }, 'Socket disconnect cleanup error');
      }
    });
  });

  ioInstance = io;
  return io;
}
