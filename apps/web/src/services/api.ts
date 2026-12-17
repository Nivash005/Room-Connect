import {
  ApiErrorResponse,
  CreateRoomResponse,
  DownloadUrlResponse,
  FileAttachmentDTO,
  JoinRequestDTO,
  JoinRequestResponse,
  LiveKitTokenResponse,
  MessageDTO,
  ParticipantDTO,
  RoomSettings,
  RoomSummary,
  UploadUrlResponse,
} from '@connectroom/shared-types';

const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api/v1`
  : '/api/v1';

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errBody: ApiErrorResponse | null = null;
    try {
      errBody = (await res.json()) as ApiErrorResponse;
    } catch {
      // ignore non-json
    }
    throw new ApiClientError(
      res.status,
      errBody?.error?.code ?? 'REQUEST_FAILED',
      errBody?.error?.message ?? `Request failed with status ${res.status}`
    );
  }

  return (await res.json()) as T;
}

export const api = {
  createRoom: (payload: {
    displayName: string;
    title?: string;
    description?: string;
    maxParticipants?: number;
    expiryMinutes?: number;
    settings?: Partial<RoomSettings>;
  }) =>
    request<CreateRoomResponse>('/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  lookupRoom: (code: string) =>
    request<{ room: RoomSummary }>(`/rooms/${encodeURIComponent(code)}`),

  updateRoomSettings: (roomId: string, settings: Partial<RoomSettings>, token: string) =>
    request<{ settings: RoomSettings }>(
      `/rooms/${roomId}/settings`,
      { method: 'PATCH', body: JSON.stringify(settings) },
      token
    ),

  endRoom: (roomId: string, token: string) =>
    request<{ ok: boolean }>(`/rooms/${roomId}/end`, { method: 'POST' }, token),

  leaveRoom: (roomId: string, token: string) =>
    request<{ ok: boolean }>(`/rooms/${roomId}/leave`, { method: 'POST' }, token),

  submitJoinRequest: (payload: { code: string; displayName: string }) =>
    request<JoinRequestResponse>('/rooms/join-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelJoinRequest: (requestId: string, pendingToken: string) =>
    request<{ ok: boolean }>(
      `/rooms/join-request/${requestId}/cancel`,
      { method: 'POST' },
      pendingToken
    ),

  checkJoinRequestStatus: (requestId: string, pendingToken: string) =>
    request<{
      status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'CLOSED';
      session?: {
        requestId: string;
        token: string;
        expiresAt: string;
        room: RoomSummary;
        participant: ParticipantDTO;
      };
    }>(`/rooms/join-request/${requestId}/status`, {}, pendingToken),

  listJoinRequests: (roomId: string, token: string) =>
    request<{ requests: JoinRequestDTO[] }>(`/rooms/${roomId}/requests`, {}, token),

  approveJoinRequest: (roomId: string, requestId: string, token: string) =>
    request<{ approved: boolean; participant: ParticipantDTO }>(
      `/rooms/${roomId}/approve/${requestId}`,
      { method: 'POST' },
      token
    ),

  rejectJoinRequest: (roomId: string, requestId: string, token: string) =>
    request<{ rejected: boolean }>(
      `/rooms/${roomId}/reject/${requestId}`,
      { method: 'POST' },
      token
    ),

  listParticipants: (roomId: string, token: string) =>
    request<{ participants: ParticipantDTO[] }>(
      `/rooms/${roomId}/participants`,
      {},
      token
    ),

  removeParticipant: (
    roomId: string,
    participantId: string,
    ban: boolean,
    token: string
  ) =>
    request<{ ok: boolean }>(
      `/rooms/${roomId}/participants/${participantId}?ban=${ban}`,
      { method: 'DELETE' },
      token
    ),

  updateParticipantPermissions: (
    roomId: string,
    participantId: string,
    updates: {
      isMutedByHost?: boolean;
      canPublishMedia?: boolean;
      canShareScreen?: boolean;
    },
    token: string
  ) =>
    request<{ participant: ParticipantDTO }>(
      `/rooms/${roomId}/participants/${participantId}`,
      { method: 'PATCH', body: JSON.stringify(updates) },
      token
    ),

  listMessages: (roomId: string, token: string) =>
    request<{ messages: MessageDTO[] }>(`/rooms/${roomId}/messages`, {}, token),

  listFiles: (roomId: string, token: string) =>
    request<{ files: FileAttachmentDTO[] }>(`/files/room/${roomId}`, {}, token),

  requestUploadUrl: (
    payload: { roomId: string; fileName: string; mimeType: string; fileSize: number },
    token: string
  ) =>
    request<UploadUrlResponse>(
      '/files/upload-url',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  completeUpload: (payload: { fileId: string; roomId: string }, token: string) =>
    request<{ file: FileAttachmentDTO; message: MessageDTO }>(
      '/files/complete',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getDownloadUrl: (fileId: string, token: string) =>
    request<DownloadUrlResponse>(`/files/${fileId}/download-url`, {}, token),

  deleteFile: (fileId: string, token: string) =>
    request<{ ok: boolean }>(`/files/${fileId}`, { method: 'DELETE' }, token),

  getLiveKitToken: (roomId: string, token: string) =>
    request<LiveKitTokenResponse>(
      `/rooms/${roomId}/livekit-token`,
      { method: 'POST' },
      token
    ),
};
