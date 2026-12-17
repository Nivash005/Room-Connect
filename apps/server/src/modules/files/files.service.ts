import crypto from 'crypto';
import {
  DownloadUrlResponse,
  FileAttachmentDTO,
  MessageDTO,
  UploadUrlResponse,
} from '@connectroom/shared-types';
import {
  getFileExtension,
  isAllowedFile,
  verifyFileMagicBytes,
} from '@connectroom/validation';
import { env } from '../../config/env';
import { query } from '../../database/pool';
import {
  createSignedDownloadUrl,
  createSignedUploadUrl,
  deleteS3Object,
  headS3Object,
  isS3Configured,
  readObjectHeaderBytes,
} from '../../services/s3';
import { Errors } from '../../utils/errors';
import * as messagesService from '../messages/messages.service';

interface FileRow {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  storage_key: string;
  original_name: string;
  mime_type: string;
  file_size: string;
  upload_verified: boolean;
  created_at: Date;
}

function mapFileRow(row: FileRow): FileAttachmentDTO {
  return {
    id: row.id,
    roomId: row.room_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    originalName: row.original_name,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    createdAt: row.created_at.toISOString(),
  };
}

export async function requestUploadUrl(params: {
  roomId: string;
  participantId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}): Promise<UploadUrlResponse> {
  if (!isS3Configured()) {
    throw Errors.internal('Object storage is not configured on the server');
  }

  if (params.fileSize > env.MAX_FILE_SIZE) {
    throw Errors.badRequest(`File exceeds maximum size of ${env.MAX_FILE_SIZE} bytes`);
  }

  if (!isAllowedFile(params.fileName, params.mimeType)) {
    throw Errors.badRequest('Unsupported file type or MIME type mismatch');
  }

  const roomRes = await query<{ status: string; settings: { allowFileSharing?: boolean } }>(
    'SELECT status, settings FROM rooms WHERE id = $1',
    [params.roomId]
  );
  const room = roomRes.rows[0];
  if (!room || room.status !== 'ACTIVE') {
    throw Errors.roomClosed();
  }
  if (room.settings?.allowFileSharing === false) {
    throw Errors.forbidden('File sharing is disabled in this room');
  }

  const ext = getFileExtension(params.fileName);
  const fileId = crypto.randomUUID();
  const safeBase = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const storageKey = `rooms/${params.roomId}/${fileId}-${safeBase}`;

  await query(
    `INSERT INTO files (id, room_id, sender_id, storage_key, original_name, mime_type, file_size, upload_verified)
     VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)`,
    [
      fileId,
      params.roomId,
      params.participantId,
      storageKey,
      params.fileName,
      params.mimeType,
      params.fileSize,
    ]
  );

  const expiresInSeconds = 300;
  const uploadUrl = await createSignedUploadUrl(
    storageKey,
    params.mimeType,
    expiresInSeconds
  );

  // Ensure ext is valid (already checked by isAllowedFile)
  void ext;

  return {
    fileId,
    storageKey,
    uploadUrl,
    expiresInSeconds,
  };
}

export async function completeUpload(params: {
  fileId: string;
  roomId: string;
  participantId: string;
}): Promise<{ file: FileAttachmentDTO; message: MessageDTO }> {
  const res = await query<FileRow>(
    `SELECT f.*, p.display_name AS sender_name
     FROM files f
     JOIN participants p ON p.id = f.sender_id
     WHERE f.id = $1 AND f.room_id = $2`,
    [params.fileId, params.roomId]
  );

  const row = res.rows[0];
  if (!row) throw Errors.notFound('File record not found');
  if (row.sender_id !== params.participantId) {
    throw Errors.forbidden('You do not own this upload');
  }

  if (!row.upload_verified) {
    const head = await headS3Object(row.storage_key);
    if (!head) {
      throw Errors.badRequest('File was not uploaded to storage');
    }
    if (head.contentLength > env.MAX_FILE_SIZE) {
      await deleteS3Object(row.storage_key).catch(() => undefined);
      await query('DELETE FROM files WHERE id = $1', [row.id]);
      throw Errors.badRequest('Uploaded file exceeds maximum allowed size');
    }

    const ext = getFileExtension(row.original_name);
    const headerBytes = await readObjectHeaderBytes(row.storage_key, 512);
    if (headerBytes && !verifyFileMagicBytes(headerBytes, ext)) {
      await deleteS3Object(row.storage_key).catch(() => undefined);
      await query('DELETE FROM files WHERE id = $1', [row.id]);
      throw Errors.badRequest('File content signature does not match its extension');
    }

    await query(
      `UPDATE files SET upload_verified = TRUE, file_size = $2 WHERE id = $1`,
      [row.id, head.contentLength || Number(row.file_size)]
    );
    row.upload_verified = true;
    row.file_size = String(head.contentLength || Number(row.file_size));
  }

  const isImage = row.mime_type.startsWith('image/');
  const message = await messagesService.createMessage({
    roomId: params.roomId,
    senderId: params.participantId,
    content: row.original_name,
    messageType: isImage ? 'IMAGE' : 'FILE',
    fileId: row.id,
  });

  return {
    file: mapFileRow(row),
    message,
  };
}

export async function listRoomFiles(roomId: string): Promise<FileAttachmentDTO[]> {
  const res = await query<FileRow>(
    `SELECT f.*, p.display_name AS sender_name
     FROM files f
     JOIN participants p ON p.id = f.sender_id
     WHERE f.room_id = $1 AND f.upload_verified = TRUE
     ORDER BY f.created_at DESC`,
    [roomId]
  );
  return res.rows.map(mapFileRow);
}

export async function getDownloadUrl(
  fileId: string,
  roomId: string
): Promise<DownloadUrlResponse> {
  const res = await query<FileRow>(
    `SELECT f.*, p.display_name AS sender_name
     FROM files f
     JOIN participants p ON p.id = f.sender_id
     WHERE f.id = $1 AND f.room_id = $2 AND f.upload_verified = TRUE`,
    [fileId, roomId]
  );

  const row = res.rows[0];
  if (!row) throw Errors.notFound('File not found in this room');

  const expiresInSeconds = 300;
  const downloadUrl = await createSignedDownloadUrl(
    row.storage_key,
    row.original_name,
    expiresInSeconds
  );

  return {
    fileId: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    downloadUrl,
    expiresInSeconds,
  };
}

export async function deleteFile(params: {
  fileId: string;
  roomId: string;
  actorId: string;
  actorRole: 'HOST' | 'PARTICIPANT';
}): Promise<void> {
  const res = await query<{ sender_id: string; storage_key: string }>(
    'SELECT sender_id, storage_key FROM files WHERE id = $1 AND room_id = $2',
    [params.fileId, params.roomId]
  );
  const row = res.rows[0];
  if (!row) throw Errors.notFound('File not found');

  if (row.sender_id !== params.actorId && params.actorRole !== 'HOST') {
    throw Errors.forbidden('Only the uploader or host can delete this file');
  }

  await deleteS3Object(row.storage_key).catch(() => undefined);
  await query('DELETE FROM files WHERE id = $1', [params.fileId]);
}
