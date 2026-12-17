import {
  CreateRoomResponse,
  ParticipantDTO,
  RoomSettings,
  RoomSummary,
} from '@connectroom/shared-types';
import { createRoomSchema, roomSettingsSchema } from '@connectroom/validation';
import { z } from 'zod';
import { env } from '../../config/env';
import { query, withTransaction } from '../../database/pool';
import { getOnlineParticipantIds, revokeRoomTokens, revokeToken } from '../../services/redis';
import {
  generateHostCredential,
  generateRoomCode,
  hashHostCredential,
} from '../../utils/crypto';
import { Errors } from '../../utils/errors';
import { enqueueRoomCleanup } from '../../workers/cleanup.worker';
import { signSessionToken } from '../auth/token.service';

export interface RoomRow {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: 'ACTIVE' | 'CLOSING' | 'CLOSED';
  max_participants: number;
  settings: RoomSettings;
  created_at: Date;
  expires_at: Date | null;
}

export interface ParticipantRow {
  id: string;
  room_id: string;
  display_name: string;
  role: 'HOST' | 'PARTICIPANT';
  status: 'ACTIVE' | 'REMOVED' | 'BANNED' | 'LEFT';
  is_hand_raised: boolean;
  is_muted_by_host: boolean;
  can_publish_media: boolean;
  can_share_screen: boolean;
  joined_at: Date;
  last_seen_at: Date;
}

export function mapParticipantRow(
  row: ParticipantRow,
  onlineIds: Set<string> = new Set()
): ParticipantDTO {
  return {
    id: row.id,
    roomId: row.room_id,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    isOnline: onlineIds.has(row.id),
    isHandRaised: row.is_hand_raised,
    isMutedByHost: row.is_muted_by_host,
    canPublishMedia: row.can_publish_media,
    canShareScreen: row.can_share_screen,
    joinedAt: row.joined_at.toISOString(),
    lastSeenAt: row.last_seen_at.toISOString(),
  };
}

export function mapRoomRow(row: RoomRow, participantCount: number): RoomSummary {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    status: row.status,
    maxParticipants: row.max_participants,
    participantCount,
    settings: row.settings,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
  };
}

export async function createRoom(
  input: z.infer<typeof createRoomSchema>
): Promise<CreateRoomResponse> {
  const settings = roomSettingsSchema.parse(input.settings ?? {});
  const hostCredential = generateHostCredential();
  const hostCredentialHash = hashHostCredential(hostCredential);
  const expiryMinutes = input.expiryMinutes ?? env.ROOM_EXPIRY_MINUTES;
  const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);
  const title = input.title || `${input.displayName}'s Room`;

  const maxAttempts = 8;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const code = generateRoomCode();
    try {
      const { roomRow, participantRow } = await withTransaction(async (client) => {
        const roomRes = await client.query<RoomRow>(
          `INSERT INTO rooms (code, host_credential_hash, title, description, max_participants, settings, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
           RETURNING id, code, title, description, status, max_participants, settings, created_at, expires_at`,
          [
            code,
            hostCredentialHash,
            title,
            input.description ?? null,
            input.maxParticipants,
            JSON.stringify(settings),
            expiresAt,
          ]
        );
        const room = roomRes.rows[0]!;

        const partRes = await client.query<ParticipantRow>(
          `INSERT INTO participants (room_id, display_name, role, status, can_publish_media, can_share_screen)
           VALUES ($1, $2, 'HOST', 'ACTIVE', TRUE, TRUE)
           RETURNING *`,
          [room.id, input.displayName]
        );
        const participant = partRes.rows[0]!;

        await client.query(
          `INSERT INTO room_events (room_id, event_type, metadata)
           VALUES ($1, 'ROOM_CREATED', $2::jsonb)`,
          [room.id, JSON.stringify({ hostId: participant.id })]
        );

        return { roomRow: room, participantRow: participant };
      });

      const { token, expiresAt: tokenExpiresAt } = signSessionToken({
        sub: participantRow.id,
        roomId: roomRow.id,
        role: 'HOST',
        displayName: participantRow.display_name,
      });

      return {
        token,
        hostCredential,
        expiresAt: tokenExpiresAt,
        room: mapRoomRow(roomRow, 1),
        participant: mapParticipantRow(participantRow, new Set([participantRow.id])),
      };
    } catch (err: unknown) {
      // Retry only on unique code collision (PostgreSQL error 23505)
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === '23505' && attempt < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }

  throw Errors.internal('Failed to generate a unique room code');
}

export async function getRoomByCode(code: string): Promise<RoomSummary> {
  const res = await query<RoomRow & { active_count: string }>(
    `SELECT r.id, r.code, r.title, r.description, r.status, r.max_participants,
            r.settings, r.created_at, r.expires_at,
            COUNT(p.id) FILTER (WHERE p.status = 'ACTIVE')::text AS active_count
     FROM rooms r
     LEFT JOIN participants p ON p.room_id = r.id
     WHERE r.code = $1
     GROUP BY r.id`,
    [code.toUpperCase()]
  );

  const row = res.rows[0];
  if (!row) {
    throw Errors.notFound('Room not found. Check the room code and try again.');
  }

  if (row.status !== 'ACTIVE') {
    throw Errors.roomClosed('This room has already closed.');
  }

  if (row.expires_at && row.expires_at.getTime() < Date.now()) {
    throw Errors.roomClosed('This room has expired.');
  }

  return mapRoomRow(row, parseInt(row.active_count, 10) || 0);
}

export async function getRoomSummaryById(roomId: string): Promise<RoomSummary> {
  const res = await query<RoomRow & { active_count: string }>(
    `SELECT r.id, r.code, r.title, r.description, r.status, r.max_participants,
            r.settings, r.created_at, r.expires_at,
            COUNT(p.id) FILTER (WHERE p.status = 'ACTIVE')::text AS active_count
     FROM rooms r
     LEFT JOIN participants p ON p.room_id = r.id
     WHERE r.id = $1
     GROUP BY r.id`,
    [roomId]
  );

  const row = res.rows[0];
  if (!row) throw Errors.notFound('Room not found');
  return mapRoomRow(row, parseInt(row.active_count, 10) || 0);
}

export async function updateRoomSettings(
  roomId: string,
  partialSettings: Partial<RoomSettings>
): Promise<RoomSettings> {
  const res = await query<{ settings: RoomSettings }>(
    `UPDATE rooms
     SET settings = settings || $2::jsonb
     WHERE id = $1 AND status = 'ACTIVE'
     RETURNING settings`,
    [roomId, JSON.stringify(partialSettings)]
  );
  if (!res.rows[0]) {
    throw Errors.roomClosed('Room is not active');
  }
  return res.rows[0].settings;
}

/**
 * Atomically transitions room to CLOSING, revokes tokens, and enqueues durable cleanup.
 */
export async function closeRoom(
  roomId: string,
  reason = 'Host ended the room'
): Promise<{ storageKeys: string[]; alreadyClosing: boolean }> {
  const result = await withTransaction(async (client) => {
    const updateRes = await client.query<{ id: string }>(
      `UPDATE rooms
       SET status = 'CLOSING', closed_at = NOW()
       WHERE id = $1 AND status = 'ACTIVE'
       RETURNING id`,
      [roomId]
    );

    if (updateRes.rowCount === 0) {
      return { alreadyClosing: true, storageKeys: [] as string[] };
    }

    const filesRes = await client.query<{ storage_key: string }>(
      'SELECT storage_key FROM files WHERE room_id = $1',
      [roomId]
    );
    const storageKeys = filesRes.rows.map((r) => r.storage_key);

    await client.query(
      `INSERT INTO room_events (room_id, event_type, metadata)
       VALUES ($1, 'ROOM_CLOSING', $2::jsonb)`,
      [roomId, JSON.stringify({ reason, fileCount: storageKeys.length })]
    );

    return { alreadyClosing: false, storageKeys };
  });

  if (result.alreadyClosing) {
    return result;
  }

  // Immediately revoke all room tokens so no further REST/Socket calls succeed
  await revokeRoomTokens(roomId);

  // Enqueue durable BullMQ cleanup (deletes S3, LiveKit, Redis, PostgreSQL room row)
  await enqueueRoomCleanup(roomId, result.storageKeys);

  return result;
}

export async function leaveRoom(
  roomId: string,
  participantId: string,
  jti: string
): Promise<{ displayName: string }> {
  const res = await query<{ display_name: string }>(
    `UPDATE participants
     SET status = 'LEFT', last_seen_at = NOW()
     WHERE id = $1 AND room_id = $2 AND status = 'ACTIVE'
     RETURNING display_name`,
    [participantId, roomId]
  );

  await revokeToken(jti);

  return { displayName: res.rows[0]?.display_name ?? 'Participant' };
}

export async function getActiveParticipants(roomId: string): Promise<ParticipantDTO[]> {
  const [res, onlineIds] = await Promise.all([
    query<ParticipantRow>(
      `SELECT * FROM participants
       WHERE room_id = $1 AND status = 'ACTIVE'
       ORDER BY CASE WHEN role = 'HOST' THEN 0 ELSE 1 END, joined_at ASC`,
      [roomId]
    ),
    getOnlineParticipantIds(roomId),
  ]);

  const onlineSet = new Set(onlineIds);
  return res.rows.map((row) => mapParticipantRow(row, onlineSet));
}
