import { ParticipantDTO } from '@connectroom/shared-types';
import { query, withTransaction } from '../../database/pool';
import { muteLiveKitParticipantAudio, removeLiveKitParticipant } from '../../services/livekit';
import { Errors } from '../../utils/errors';
import { mapParticipantRow, ParticipantRow } from '../rooms/rooms.service';

export async function removeOrBanParticipant(
  roomId: string,
  targetParticipantId: string,
  ban: boolean
): Promise<{ displayName: string }> {
  const displayName = await withTransaction(async (client) => {
    const res = await client.query<ParticipantRow>(
      `SELECT * FROM participants WHERE id = $1 AND room_id = $2`,
      [targetParticipantId, roomId]
    );
    const target = res.rows[0];
    if (!target) {
      throw Errors.notFound('Participant not found');
    }
    if (target.role === 'HOST') {
      throw Errors.forbidden('Cannot remove the room host');
    }

    const newStatus = ban ? 'BANNED' : 'REMOVED';
    await client.query(
      `UPDATE participants SET status = $3, last_seen_at = NOW() WHERE id = $1 AND room_id = $2`,
      [targetParticipantId, roomId, newStatus]
    );

    if (ban) {
      await client.query(
        `INSERT INTO room_bans (room_id, participant_id, display_name)
         VALUES ($1, $2, $3)`,
        [roomId, targetParticipantId, target.display_name]
      );
    }

    return target.display_name;
  });

  await removeLiveKitParticipant(roomId, targetParticipantId);

  return { displayName };
}

export async function updateParticipantPermissions(
  roomId: string,
  targetParticipantId: string,
  updates: {
    isMutedByHost?: boolean;
    canPublishMedia?: boolean;
    canShareScreen?: boolean;
  }
): Promise<ParticipantDTO> {
  const fields: string[] = [];
  const values: unknown[] = [targetParticipantId, roomId];
  let idx = 3;

  if (updates.isMutedByHost !== undefined) {
    fields.push(`is_muted_by_host = $${idx++}`);
    values.push(updates.isMutedByHost);
  }
  if (updates.canPublishMedia !== undefined) {
    fields.push(`can_publish_media = $${idx++}`);
    values.push(updates.canPublishMedia);
  }
  if (updates.canShareScreen !== undefined) {
    fields.push(`can_share_screen = $${idx++}`);
    values.push(updates.canShareScreen);
  }

  if (fields.length === 0) {
    throw Errors.badRequest('No permission fields provided');
  }

  const res = await query<ParticipantRow>(
    `UPDATE participants
     SET ${fields.join(', ')}
     WHERE id = $1 AND room_id = $2 AND status = 'ACTIVE'
     RETURNING *`,
    values
  );

  const row = res.rows[0];
  if (!row) {
    throw Errors.notFound('Active participant not found');
  }

  if (updates.isMutedByHost !== undefined) {
    await muteLiveKitParticipantAudio(roomId, targetParticipantId, updates.isMutedByHost);
  }

  return mapParticipantRow(row);
}
