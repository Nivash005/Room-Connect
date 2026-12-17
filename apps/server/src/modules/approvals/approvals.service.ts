import {
  AuthSessionResponse,
  JoinRequestDTO,
  JoinRequestResponse,
} from '@connectroom/shared-types';
import { query, withTransaction } from '../../database/pool';
import { Errors } from '../../utils/errors';
import { signSessionToken } from '../auth/token.service';
import {
  mapParticipantRow,
  mapRoomRow,
  ParticipantRow,
  RoomRow,
} from '../rooms/rooms.service';

interface JoinRequestRow {
  id: string;
  room_id: string;
  display_name: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  requested_at: Date;
  resolved_at: Date | null;
}

export function mapJoinRequestRow(row: JoinRequestRow): JoinRequestDTO {
  return {
    id: row.id,
    roomId: row.room_id,
    displayName: row.display_name,
    status: row.status,
    requestedAt: row.requested_at.toISOString(),
    resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
  };
}

export async function createJoinRequest(
  code: string,
  displayName: string
): Promise<{ response: JoinRequestResponse; requestDto: JoinRequestDTO }> {
  const roomRes = await query<RoomRow & { active_count: string }>(
    `SELECT r.*, COUNT(p.id) FILTER (WHERE p.status = 'ACTIVE')::text AS active_count
     FROM rooms r
     LEFT JOIN participants p ON p.room_id = r.id
     WHERE r.code = $1
     GROUP BY r.id`,
    [code.toUpperCase()]
  );

  const room = roomRes.rows[0];
  if (!room) {
    throw Errors.notFound('Room not found. Please check the room code.');
  }
  if (room.status !== 'ACTIVE') {
    throw Errors.roomClosed('This room is closing or has already closed.');
  }
  if (room.expires_at && room.expires_at.getTime() < Date.now()) {
    throw Errors.roomClosed('This room has expired.');
  }

  const activeCount = parseInt(room.active_count, 10) || 0;
  if (activeCount >= room.max_participants) {
    throw Errors.conflict('This room has reached its maximum participant capacity.');
  }

  // Check room ban list
  const banRes = await query(
    `SELECT 1 FROM room_bans WHERE room_id = $1 AND LOWER(display_name) = LOWER($2) LIMIT 1`,
    [room.id, displayName]
  );
  if (banRes.rowCount && banRes.rowCount > 0) {
    throw Errors.forbidden('You have been banned from this room.');
  }

  const reqRes = await query<JoinRequestRow>(
    `INSERT INTO join_requests (room_id, display_name, status)
     VALUES ($1, $2, 'PENDING')
     RETURNING *`,
    [room.id, displayName]
  );
  const reqRow = reqRes.rows[0]!;

  const { token: pendingToken } = signSessionToken(
    {
      sub: reqRow.id,
      roomId: room.id,
      role: 'PENDING',
      displayName,
    },
    60 * 60 // 1 hour pending window
  );

  return {
    response: {
      requestId: reqRow.id,
      roomId: room.id,
      roomCode: room.code,
      roomTitle: room.title,
      status: reqRow.status,
      pendingToken,
    },
    requestDto: mapJoinRequestRow(reqRow),
  };
}

export async function listPendingRequests(roomId: string): Promise<JoinRequestDTO[]> {
  const res = await query<JoinRequestRow>(
    `SELECT * FROM join_requests
     WHERE room_id = $1 AND status = 'PENDING'
     ORDER BY requested_at ASC`,
    [roomId]
  );
  return res.rows.map(mapJoinRequestRow);
}

export async function approveJoinRequest(
  roomId: string,
  requestId: string
): Promise<AuthSessionResponse & { requestId: string }> {
  const { roomRow, participantRow, activeCount } = await withTransaction(async (client) => {
    // Lock room row to enforce capacity atomically
    const roomRes = await client.query<RoomRow>(
      `SELECT * FROM rooms WHERE id = $1 FOR UPDATE`,
      [roomId]
    );
    const room = roomRes.rows[0];
    if (!room || room.status !== 'ACTIVE') {
      throw Errors.roomClosed('Room is not active');
    }

    const reqRes = await client.query<JoinRequestRow>(
      `UPDATE join_requests
       SET status = 'APPROVED', resolved_at = NOW()
       WHERE id = $1 AND room_id = $2 AND status = 'PENDING'
       RETURNING *`,
      [requestId, roomId]
    );
    const reqRow = reqRes.rows[0];
    if (!reqRow) {
      throw Errors.conflict('Join request was already resolved or does not exist.');
    }

    const countRes = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM participants WHERE room_id = $1 AND status = 'ACTIVE'`,
      [roomId]
    );
    const currentCount = parseInt(countRes.rows[0]?.count ?? '0', 10);
    if (currentCount >= room.max_participants) {
      throw Errors.conflict('Room is at maximum capacity');
    }

    const partRes = await client.query<ParticipantRow>(
      `INSERT INTO participants (
         room_id, display_name, role, status,
         is_muted_by_host, can_publish_media, can_share_screen
       )
       VALUES ($1, $2, 'PARTICIPANT', 'ACTIVE', $3, TRUE, $4)
       RETURNING *`,
      [
        roomId,
        reqRow.display_name,
        Boolean(room.settings.muteOnJoin),
        Boolean(room.settings.allowScreenShare),
      ]
    );

    await client.query(
      `INSERT INTO room_events (room_id, event_type, metadata)
       VALUES ($1, 'JOIN_APPROVED', $2::jsonb)`,
      [roomId, JSON.stringify({ requestId, participantId: partRes.rows[0]!.id })]
    );

    return {
      roomRow: room,
      participantRow: partRes.rows[0]!,
      activeCount: currentCount + 1,
    };
  });

  const { token, expiresAt } = signSessionToken({
    sub: participantRow.id,
    roomId: roomRow.id,
    role: 'PARTICIPANT',
    displayName: participantRow.display_name,
  });

  return {
    requestId,
    token,
    expiresAt,
    room: mapRoomRow(roomRow, activeCount),
    participant: mapParticipantRow(participantRow),
  };
}

export async function rejectJoinRequest(
  roomId: string,
  requestId: string
): Promise<JoinRequestDTO> {
  const res = await query<JoinRequestRow>(
    `UPDATE join_requests
     SET status = 'REJECTED', resolved_at = NOW()
     WHERE id = $1 AND room_id = $2 AND status = 'PENDING'
     RETURNING *`,
    [requestId, roomId]
  );

  const row = res.rows[0];
  if (!row) {
    throw Errors.conflict('Join request was already resolved or does not exist.');
  }
  return mapJoinRequestRow(row);
}

export async function cancelJoinRequest(
  roomId: string,
  requestId: string
): Promise<void> {
  await query(
    `UPDATE join_requests
     SET status = 'CANCELLED', resolved_at = NOW()
     WHERE id = $1 AND room_id = $2 AND status = 'PENDING'`,
    [requestId, roomId]
  );
}

export async function getJoinRequestStatus(
  roomId: string,
  requestId: string
): Promise<{
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'CLOSED';
  session?: AuthSessionResponse & { requestId: string };
}> {
  const roomRes = await query<RoomRow & { active_count: string }>(
    `SELECT r.*, COUNT(p.id) FILTER (WHERE p.status = 'ACTIVE')::text AS active_count
     FROM rooms r
     LEFT JOIN participants p ON p.room_id = r.id
     WHERE r.id = $1
     GROUP BY r.id`,
    [roomId]
  );
  const room = roomRes.rows[0];
  if (!room || room.status !== 'ACTIVE') {
    return { status: 'CLOSED' };
  }

  const reqRes = await query<JoinRequestRow>(
    `SELECT * FROM join_requests WHERE id = $1 AND room_id = $2`,
    [requestId, roomId]
  );
  const reqRow = reqRes.rows[0];
  if (!reqRow) {
    return { status: 'REJECTED' };
  }

  if (reqRow.status !== 'APPROVED') {
    return { status: reqRow.status };
  }

  const partRes = await query<ParticipantRow>(
    `SELECT * FROM participants
     WHERE room_id = $1 AND display_name = $2 AND status = 'ACTIVE'
     ORDER BY joined_at DESC LIMIT 1`,
    [roomId, reqRow.display_name]
  );
  const participant = partRes.rows[0];
  if (!participant) {
    return { status: 'REJECTED' };
  }

  const { token, expiresAt } = signSessionToken({
    sub: participant.id,
    roomId: room.id,
    role: 'PARTICIPANT',
    displayName: participant.display_name,
  });

  return {
    status: 'APPROVED',
    session: {
      requestId,
      token,
      expiresAt,
      room: mapRoomRow(room, parseInt(room.active_count, 10) || 1),
      participant: mapParticipantRow(participant),
    },
  };
}
