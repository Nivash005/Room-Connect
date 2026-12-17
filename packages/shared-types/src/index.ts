export type RoomStatus = 'ACTIVE' | 'CLOSING' | 'CLOSED';

export type ParticipantRole = 'HOST' | 'PARTICIPANT';

export type ParticipantStatus = 'ACTIVE' | 'REMOVED' | 'BANNED' | 'LEFT';

export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type MessageType = 'TEXT' | 'FILE' | 'IMAGE' | 'SYSTEM';

export type CleanupStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';

export interface RoomSettings {
  allowVideo: boolean;
  allowAudio: boolean;
  allowScreenShare: boolean;
  allowFileSharing: boolean;
  allowChat: boolean;
  audioOnlyDefault: boolean;
  muteOnJoin: boolean;
}

export interface RoomSummary {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: RoomStatus;
  maxParticipants: number;
  participantCount: number;
  settings: RoomSettings;
  createdAt: string;
  expiresAt: string | null;
}

export interface ParticipantDTO {
  id: string;
  roomId: string;
  displayName: string;
  role: ParticipantRole;
  status: ParticipantStatus;
  isOnline: boolean;
  isHandRaised: boolean;
  isMutedByHost: boolean;
  canPublishMedia: boolean;
  canShareScreen: boolean;
  joinedAt: string;
  lastSeenAt: string;
}

export interface JoinRequestDTO {
  id: string;
  roomId: string;
  displayName: string;
  status: JoinRequestStatus;
  requestedAt: string;
  resolvedAt: string | null;
}

export interface MessageReactionDTO {
  id: string;
  messageId: string;
  participantId: string;
  displayName: string;
  emoji: string;
}

export interface FileAttachmentDTO {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
}

export interface MessageDTO {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: ParticipantRole;
  content: string;
  messageType: MessageType;
  replyToId: string | null;
  replyToPreview?: {
    id: string;
    senderName: string;
    content: string;
  } | null;
  file?: FileAttachmentDTO | null;
  reactions: MessageReactionDTO[];
  createdAt: string;
  editedAt: string | null;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  room: RoomSummary;
  participant: ParticipantDTO;
}

export interface CreateRoomResponse {
  token: string;
  hostCredential: string;
  expiresAt: string;
  room: RoomSummary;
  participant: ParticipantDTO;
}

export interface JoinRequestResponse {
  requestId: string;
  roomId: string;
  roomCode: string;
  roomTitle: string;
  status: JoinRequestStatus;
  pendingToken: string;
}

export interface LiveKitTokenResponse {
  token: string;
  url: string;
  roomName: string;
  participantIdentity: string;
}

export interface UploadUrlResponse {
  fileId: string;
  storageKey: string;
  uploadUrl: string;
  expiresInSeconds: number;
}

export interface DownloadUrlResponse {
  fileId: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  downloadUrl: string;
  expiresInSeconds: number;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// ==========================================
// Socket.IO Event Contracts
// ==========================================

export interface ServerToClientEvents {
  'room:joined': (payload: {
    room: RoomSummary;
    participant: ParticipantDTO;
    participants: ParticipantDTO[];
    onlineIds: string[];
  }) => void;
  'room:closed': (payload: { roomId: string; reason: string }) => void;
  'room:settings_updated': (payload: { settings: RoomSettings }) => void;

  'message:new': (message: MessageDTO) => void;
  'message:updated': (message: MessageDTO) => void;
  'message:deleted': (payload: { messageId: string; roomId: string }) => void;
  'message:reaction': (payload: {
    messageId: string;
    reactions: MessageReactionDTO[];
  }) => void;

  'typing:update': (payload: {
    roomId: string;
    typingParticipants: Array<{ participantId: string; displayName: string }>;
  }) => void;

  'participant:joined': (participant: ParticipantDTO) => void;
  'participant:left': (payload: {
    participantId: string;
    displayName: string;
    reason: 'left' | 'removed' | 'banned' | 'disconnected';
  }) => void;
  'participant:updated': (participant: ParticipantDTO) => void;
  'participant:presence': (payload: {
    participantId: string;
    isOnline: boolean;
  }) => void;
  'participant:kicked': (payload: {
    roomId: string;
    banned: boolean;
    reason: string;
  }) => void;

  'join:requested': (request: JoinRequestDTO) => void;
  'join:approved': (payload: AuthSessionResponse & { requestId: string }) => void;
  'join:rejected': (payload: { requestId: string; roomId: string; reason?: string }) => void;

  'file:uploaded': (file: FileAttachmentDTO) => void;
  'file:deleted': (payload: { fileId: string; roomId: string }) => void;

  'error:event': (payload: { code: string; message: string }) => void;
}

export interface ClientToServerEvents {
  'room:join': (
    payload: { roomId: string },
    callback?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  'room:leave': (payload: { roomId: string }) => void;

  'message:send': (
    payload: {
      roomId: string;
      content: string;
      messageType?: MessageType;
      replyToId?: string | null;
    },
    callback?: (res: { ok: boolean; message?: MessageDTO; error?: string }) => void
  ) => void;
  'message:edit': (
    payload: { roomId: string; messageId: string; content: string },
    callback?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  'message:delete': (
    payload: { roomId: string; messageId: string },
    callback?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  'message:react': (
    payload: { roomId: string; messageId: string; emoji: string },
    callback?: (res: { ok: boolean; error?: string }) => void
  ) => void;

  'typing:start': (payload: { roomId: string }) => void;
  'typing:stop': (payload: { roomId: string }) => void;

  'participant:raise_hand': (payload: { roomId: string; raised: boolean }) => void;

  'join:request': (payload: { requestId: string; roomId: string }) => void;
}
