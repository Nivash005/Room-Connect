import {
  FileAttachmentDTO,
  MessageDTO,
  MessageReactionDTO,
  MessageType,
  ParticipantRole,
} from '@connectroom/shared-types';
import { query } from '../../database/pool';
import { Errors } from '../../utils/errors';

interface MessageRow {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: ParticipantRole;
  content: string;
  message_type: MessageType;
  reply_to_id: string | null;
  reply_sender_name: string | null;
  reply_content: string | null;
  file_id: string | null;
  file_original_name: string | null;
  file_mime_type: string | null;
  file_size: string | null;
  file_created_at: Date | null;
  created_at: Date;
  edited_at: Date | null;
}

interface ReactionRow {
  id: string;
  message_id: string;
  participant_id: string;
  display_name: string;
  emoji: string;
}

async function getReactionsForMessages(
  messageIds: string[]
): Promise<Map<string, MessageReactionDTO[]>> {
  const map = new Map<string, MessageReactionDTO[]>();
  if (messageIds.length === 0) return map;

  const res = await query<ReactionRow>(
    `SELECT mr.id, mr.message_id, mr.participant_id, p.display_name, mr.emoji
     FROM message_reactions mr
     JOIN participants p ON p.id = mr.participant_id
     WHERE mr.message_id = ANY($1::uuid[])
     ORDER BY mr.created_at ASC`,
    [messageIds]
  );

  for (const r of res.rows) {
    const list = map.get(r.message_id) ?? [];
    list.push({
      id: r.id,
      messageId: r.message_id,
      participantId: r.participant_id,
      displayName: r.display_name,
      emoji: r.emoji,
    });
    map.set(r.message_id, list);
  }
  return map;
}

function mapMessageRow(
  row: MessageRow,
  reactions: MessageReactionDTO[]
): MessageDTO {
  let file: FileAttachmentDTO | null = null;
  if (row.file_id && row.file_original_name && row.file_mime_type && row.file_size) {
    file = {
      id: row.file_id,
      roomId: row.room_id,
      senderId: row.sender_id,
      senderName: row.sender_name,
      originalName: row.file_original_name,
      mimeType: row.file_mime_type,
      fileSize: Number(row.file_size),
      createdAt: (row.file_created_at ?? row.created_at).toISOString(),
    };
  }

  return {
    id: row.id,
    roomId: row.room_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    senderRole: row.sender_role,
    content: row.content,
    messageType: row.message_type,
    replyToId: row.reply_to_id,
    replyToPreview:
      row.reply_to_id && row.reply_sender_name && row.reply_content
        ? {
            id: row.reply_to_id,
            senderName: row.reply_sender_name,
            content: row.reply_content.slice(0, 120),
          }
        : null,
    file,
    reactions,
    createdAt: row.created_at.toISOString(),
    editedAt: row.edited_at ? row.edited_at.toISOString() : null,
  };
}

const MESSAGE_SELECT = `
  SELECT m.id, m.room_id, m.sender_id, p.display_name AS sender_name, p.role AS sender_role,
         m.content, m.message_type, m.reply_to_id,
         rp.display_name AS reply_sender_name, rm.content AS reply_content,
         m.file_id, f.original_name AS file_original_name, f.mime_type AS file_mime_type,
         f.file_size::text AS file_size, f.created_at AS file_created_at,
         m.created_at, m.edited_at
  FROM messages m
  JOIN participants p ON p.id = m.sender_id
  LEFT JOIN messages rm ON rm.id = m.reply_to_id
  LEFT JOIN participants rp ON rp.id = rm.sender_id
  LEFT JOIN files f ON f.id = m.file_id
`;

export async function listRoomMessages(
  roomId: string,
  limit = 100
): Promise<MessageDTO[]> {
  const res = await query<MessageRow>(
    `${MESSAGE_SELECT}
     WHERE m.room_id = $1
     ORDER BY m.created_at ASC
     LIMIT $2`,
    [roomId, limit]
  );

  const ids = res.rows.map((r) => r.id);
  const reactionMap = await getReactionsForMessages(ids);
  return res.rows.map((r) => mapMessageRow(r, reactionMap.get(r.id) ?? []));
}

export async function createMessage(params: {
  roomId: string;
  senderId: string;
  content: string;
  messageType?: MessageType;
  replyToId?: string | null;
  fileId?: string | null;
}): Promise<MessageDTO> {
  // Check room allows chat
  const roomRes = await query<{ status: string; settings: { allowChat?: boolean } }>(
    'SELECT status, settings FROM rooms WHERE id = $1',
    [params.roomId]
  );
  const room = roomRes.rows[0];
  if (!room || room.status !== 'ACTIVE') {
    throw Errors.roomClosed();
  }
  if (room.settings?.allowChat === false && params.messageType === 'TEXT') {
    throw Errors.forbidden('Chat is disabled in this room');
  }

  const insertRes = await query<{ id: string }>(
    `INSERT INTO messages (room_id, sender_id, content, message_type, reply_to_id, file_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      params.roomId,
      params.senderId,
      params.content,
      params.messageType ?? 'TEXT',
      params.replyToId ?? null,
      params.fileId ?? null,
    ]
  );

  const msgId = insertRes.rows[0]!.id;
  const fullRes = await query<MessageRow>(`${MESSAGE_SELECT} WHERE m.id = $1`, [msgId]);
  return mapMessageRow(fullRes.rows[0]!, []);
}

export async function editMessage(params: {
  roomId: string;
  messageId: string;
  actorId: string;
  content: string;
}): Promise<MessageDTO> {
  const existing = await query<{ sender_id: string }>(
    'SELECT sender_id FROM messages WHERE id = $1 AND room_id = $2',
    [params.messageId, params.roomId]
  );
  const row = existing.rows[0];
  if (!row) throw Errors.notFound('Message not found');
  if (row.sender_id !== params.actorId) {
    throw Errors.forbidden('You can only edit your own messages');
  }

  await query(
    'UPDATE messages SET content = $1, edited_at = NOW() WHERE id = $2',
    [params.content, params.messageId]
  );

  const fullRes = await query<MessageRow>(`${MESSAGE_SELECT} WHERE m.id = $1`, [
    params.messageId,
  ]);
  const reactionMap = await getReactionsForMessages([params.messageId]);
  return mapMessageRow(fullRes.rows[0]!, reactionMap.get(params.messageId) ?? []);
}

export async function deleteMessage(params: {
  roomId: string;
  messageId: string;
  actorId: string;
  actorRole: ParticipantRole;
}): Promise<void> {
  const existing = await query<{ sender_id: string }>(
    'SELECT sender_id FROM messages WHERE id = $1 AND room_id = $2',
    [params.messageId, params.roomId]
  );
  const row = existing.rows[0];
  if (!row) throw Errors.notFound('Message not found');

  if (row.sender_id !== params.actorId && params.actorRole !== 'HOST') {
    throw Errors.forbidden('Only the sender or host can delete this message');
  }

  await query('DELETE FROM messages WHERE id = $1 AND room_id = $2', [
    params.messageId,
    params.roomId,
  ]);
}

export async function toggleReaction(params: {
  roomId: string;
  messageId: string;
  participantId: string;
  emoji: string;
}): Promise<MessageReactionDTO[]> {
  const msgCheck = await query(
    'SELECT 1 FROM messages WHERE id = $1 AND room_id = $2',
    [params.messageId, params.roomId]
  );
  if (!msgCheck.rowCount) throw Errors.notFound('Message not found');

  const existing = await query<{ id: string }>(
    `SELECT id FROM message_reactions
     WHERE message_id = $1 AND participant_id = $2 AND emoji = $3`,
    [params.messageId, params.participantId, params.emoji]
  );

  if (existing.rowCount && existing.rowCount > 0) {
    await query('DELETE FROM message_reactions WHERE id = $1', [existing.rows[0]!.id]);
  } else {
    await query(
      `INSERT INTO message_reactions (message_id, participant_id, emoji)
       VALUES ($1, $2, $3)`,
      [params.messageId, params.participantId, params.emoji]
    );
  }

  const map = await getReactionsForMessages([params.messageId]);
  return map.get(params.messageId) ?? [];
}
