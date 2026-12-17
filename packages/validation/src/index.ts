import { z } from 'zod';

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;
export const ROOM_CODE_REGEX = /^CR-[A-Z2-9]{6}$/;

export const displayNameSchema = z
  .string()
  .trim()
  .min(DISPLAY_NAME_MIN, `Display name must be at least ${DISPLAY_NAME_MIN} characters`)
  .max(DISPLAY_NAME_MAX, `Display name must be at most ${DISPLAY_NAME_MAX} characters`)
  .regex(/^[\p{L}\p{N}\s._-]+$/u, 'Display name contains invalid characters');

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(ROOM_CODE_REGEX, 'Room code must match format CR-XXXXXX');

export const roomSettingsSchema = z.object({
  allowVideo: z.boolean().default(true),
  allowAudio: z.boolean().default(true),
  allowScreenShare: z.boolean().default(true),
  allowFileSharing: z.boolean().default(true),
  allowChat: z.boolean().default(true),
  audioOnlyDefault: z.boolean().default(false),
  muteOnJoin: z.boolean().default(false),
});

export const createRoomSchema = z.object({
  displayName: displayNameSchema,
  title: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  maxParticipants: z.number().int().min(2).max(100).default(50),
  expiryMinutes: z.number().int().min(15).max(10080).optional(),
  settings: roomSettingsSchema.partial().optional(),
});

export const joinRequestSchema = z.object({
  code: roomCodeSchema,
  displayName: displayNameSchema,
});

export const updateRoomSettingsSchema = roomSettingsSchema.partial();

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(4000, 'Message too long'),
  messageType: z.enum(['TEXT', 'FILE', 'IMAGE']).default('TEXT'),
  replyToId: z.string().uuid().nullable().optional(),
});

export const editMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(4000, 'Message too long'),
});

export const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const updateParticipantPermissionsSchema = z.object({
  isMutedByHost: z.boolean().optional(),
  canPublishMedia: z.boolean().optional(),
  canShareScreen: z.boolean().optional(),
});

export const ALLOWED_FILE_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'txt',
  'zip',
  'mp4',
  'webm',
  'mp3',
  'wav',
] as const;

export const ALLOWED_MIME_TYPES: Record<string, string[]> = {
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
  pdf: ['application/pdf'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
  ],
  xlsx: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
  ],
  pptx: [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
  ],
  txt: ['text/plain'],
  zip: ['application/zip', 'application/x-zip-compressed'],
  mp4: ['video/mp4'],
  webm: ['video/webm', 'audio/webm'],
  mp3: ['audio/mpeg', 'audio/mp3'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave'],
};

export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

export const requestUploadUrlSchema = z.object({
  roomId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(150),
  fileSize: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
});

export const completeUploadSchema = z.object({
  fileId: z.string().uuid(),
  roomId: z.string().uuid(),
});

export function getFileExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
}

export function isAllowedFile(fileName: string, mimeType: string): boolean {
  const ext = getFileExtension(fileName);
  const allowedMimes = ALLOWED_MIME_TYPES[ext];
  if (!allowedMimes) return false;
  return allowedMimes.includes(mimeType.toLowerCase());
}

/**
 * Validates file magic bytes against expected extension/mime signature.
 * Returns true for plain text if no binary null-byte header is detected.
 */
export function verifyFileMagicBytes(buffer: Uint8Array, ext: string): boolean {
  if (buffer.length < 4) {
    return ext === 'txt';
  }
  const hex = Array.from(buffer.slice(0, 12))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return hex.startsWith('ffd8ff');
    case 'png':
      return hex.startsWith('89504e470d0a1a0a');
    case 'webp':
      return hex.startsWith('52494646') && hex.slice(16, 24) === '57454250';
    case 'pdf':
      return hex.startsWith('25504446'); // %PDF
    case 'zip':
    case 'docx':
    case 'xlsx':
    case 'pptx':
      return hex.startsWith('504b0304') || hex.startsWith('504b0506');
    case 'mp4':
      return hex.slice(8, 16) === '66747970'; // ftyp
    case 'webm':
      return hex.startsWith('1a45dfa3');
    case 'mp3':
      return hex.startsWith('494433') || hex.startsWith('fffb') || hex.startsWith('fff3');
    case 'wav':
      return hex.startsWith('52494646') && hex.slice(16, 24) === '57415645';
    case 'txt': {
      // Reject binary files masquerading as .txt
      const sample = buffer.slice(0, 512);
      return !sample.includes(0);
    }
    default:
      return false;
  }
}
