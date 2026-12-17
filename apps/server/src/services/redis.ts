import Redis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
  lazyConnect: true,
});

redis.on('error', (err) => {
  logger.error({ err }, 'Redis client error');
});

export function createRedisClient(): Redis {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });
  client.on('error', (err) => {
    logger.error({ err }, 'Redis secondary client error');
  });
  return client;
}

export const RedisKeys = {
  roomOnline: (roomId: string) => `room:${roomId}:online`,
  roomTyping: (roomId: string) => `room:${roomId}:typing`,
  roomSockets: (roomId: string) => `room:${roomId}:sockets`,
  participantSockets: (participantId: string) => `participant:${participantId}:sockets`,
  revokedToken: (jti: string) => `revoked:jti:${jti}`,
  revokedRoom: (roomId: string) => `revoked:room:${roomId}`,
  hostGraceTimer: (roomId: string) => `room:${roomId}:host_grace`,
};

export async function setParticipantOnline(
  roomId: string,
  participantId: string,
  socketId: string
): Promise<void> {
  const pipeline = redis.pipeline();
  pipeline.sadd(RedisKeys.roomOnline(roomId), participantId);
  pipeline.sadd(RedisKeys.roomSockets(roomId), socketId);
  pipeline.sadd(RedisKeys.participantSockets(participantId), socketId);
  await pipeline.exec();
}

export async function removeParticipantSocket(
  roomId: string,
  participantId: string,
  socketId: string
): Promise<boolean> {
  await redis.srem(RedisKeys.roomSockets(roomId), socketId);
  await redis.srem(RedisKeys.participantSockets(participantId), socketId);
  const remaining = await redis.scard(RedisKeys.participantSockets(participantId));
  if (remaining === 0) {
    await redis.srem(RedisKeys.roomOnline(roomId), participantId);
    await redis.hdel(RedisKeys.roomTyping(roomId), participantId);
    return true; // participant is now fully offline
  }
  return false;
}

export async function getOnlineParticipantIds(roomId: string): Promise<string[]> {
  return redis.smembers(RedisKeys.roomOnline(roomId));
}

export async function setTyping(
  roomId: string,
  participantId: string,
  displayName: string,
  isTyping: boolean
): Promise<Array<{ participantId: string; displayName: string }>> {
  const key = RedisKeys.roomTyping(roomId);
  if (isTyping) {
    await redis.hset(
      key,
      participantId,
      JSON.stringify({ displayName, ts: Date.now() })
    );
    await redis.expire(key, 15);
  } else {
    await redis.hdel(key, participantId);
  }

  const all = await redis.hgetall(key);
  const now = Date.now();
  const active: Array<{ participantId: string; displayName: string }> = [];
  for (const [pid, raw] of Object.entries(all)) {
    try {
      const parsed = JSON.parse(raw) as { displayName: string; ts: number };
      if (now - parsed.ts < 8000) {
        active.push({ participantId: pid, displayName: parsed.displayName });
      }
    } catch {
      // ignore malformed entry
    }
  }
  return active;
}

export async function revokeToken(jti: string, ttlSeconds = 86400): Promise<void> {
  await redis.set(RedisKeys.revokedToken(jti), '1', 'EX', ttlSeconds);
}

export async function revokeRoomTokens(roomId: string, ttlSeconds = 86400 * 7): Promise<void> {
  await redis.set(RedisKeys.revokedRoom(roomId), '1', 'EX', ttlSeconds);
}

export async function isTokenRevoked(jti: string, roomId: string): Promise<boolean> {
  const [jtiRevoked, roomRevoked] = await redis.mget(
    RedisKeys.revokedToken(jti),
    RedisKeys.revokedRoom(roomId)
  );
  return jtiRevoked === '1' || roomRevoked === '1';
}

export async function clearRoomRedisKeys(roomId: string): Promise<void> {
  const onlineIds = await redis.smembers(RedisKeys.roomOnline(roomId));
  const pipeline = redis.pipeline();
  pipeline.del(RedisKeys.roomOnline(roomId));
  pipeline.del(RedisKeys.roomTyping(roomId));
  pipeline.del(RedisKeys.roomSockets(roomId));
  pipeline.del(RedisKeys.hostGraceTimer(roomId));
  for (const pid of onlineIds) {
    pipeline.del(RedisKeys.participantSockets(pid));
  }
  await pipeline.exec();
}
