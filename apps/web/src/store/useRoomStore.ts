import {
  FileAttachmentDTO,
  JoinRequestDTO,
  MessageDTO,
  ParticipantDTO,
  RoomSettings,
  RoomSummary,
} from '@connectroom/shared-types';
import { create } from 'zustand';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'danger';
}

interface PendingSession {
  requestId: string;
  roomId: string;
  roomCode: string;
  roomTitle: string;
  pendingToken: string;
  displayName: string;
}

interface RoomStoreState {
  token: string | null;
  room: RoomSummary | null;
  participant: ParticipantDTO | null;
  participants: ParticipantDTO[];
  pendingRequests: JoinRequestDTO[];
  messages: MessageDTO[];
  files: FileAttachmentDTO[];
  typingParticipants: Array<{ participantId: string; displayName: string }>;
  pendingSession: PendingSession | null;
  closedReason: string | null;
  isConnected: boolean;
  isInCall: boolean;
  audioOnly: boolean;
  toasts: ToastItem[];

  setSession: (payload: {
    token: string;
    room: RoomSummary;
    participant: ParticipantDTO;
  }) => void;
  setPendingSession: (pending: PendingSession | null) => void;
  setRoom: (room: RoomSummary) => void;
  updateRoomSettings: (settings: RoomSettings) => void;
  setParticipants: (participants: ParticipantDTO[]) => void;
  upsertParticipant: (participant: ParticipantDTO) => void;
  removeParticipant: (participantId: string) => void;
  setParticipantPresence: (participantId: string, isOnline: boolean) => void;
  setPendingRequests: (requests: JoinRequestDTO[]) => void;
  addPendingRequest: (request: JoinRequestDTO) => void;
  removePendingRequest: (requestId: string) => void;
  setMessages: (messages: MessageDTO[]) => void;
  addMessage: (message: MessageDTO) => void;
  updateMessage: (message: MessageDTO) => void;
  deleteMessage: (messageId: string) => void;
  updateMessageReactions: (
    messageId: string,
    reactions: MessageDTO['reactions']
  ) => void;
  setFiles: (files: FileAttachmentDTO[]) => void;
  addFile: (file: FileAttachmentDTO) => void;
  removeFile: (fileId: string) => void;
  setTypingParticipants: (
    typing: Array<{ participantId: string; displayName: string }>
  ) => void;
  setConnected: (connected: boolean) => void;
  setInCall: (inCall: boolean) => void;
  setAudioOnly: (audioOnly: boolean) => void;
  setClosedReason: (reason: string | null) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  resetSession: () => void;
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  token: null,
  room: null,
  participant: null,
  participants: [],
  pendingRequests: [],
  messages: [],
  files: [],
  typingParticipants: [],
  pendingSession: null,
  closedReason: null,
  isConnected: false,
  isInCall: false,
  audioOnly: false,
  toasts: [],

  setSession: ({ token, room, participant }) =>
    set({ token, room, participant, closedReason: null, pendingSession: null }),

  setPendingSession: (pendingSession) => set({ pendingSession }),

  setRoom: (room) => set({ room }),

  updateRoomSettings: (settings) =>
    set((state) => ({
      room: state.room ? { ...state.room, settings } : null,
    })),

  setParticipants: (participants) => set({ participants }),

  upsertParticipant: (participant) =>
    set((state) => {
      const exists = state.participants.some((p) => p.id === participant.id);
      const participants = exists
        ? state.participants.map((p) => (p.id === participant.id ? participant : p))
        : [...state.participants, participant];
      const self =
        state.participant?.id === participant.id ? participant : state.participant;
      return { participants, participant: self };
    }),

  removeParticipant: (participantId) =>
    set((state) => ({
      participants: state.participants.filter((p) => p.id !== participantId),
    })),

  setParticipantPresence: (participantId, isOnline) =>
    set((state) => ({
      participants: state.participants.map((p) =>
        p.id === participantId ? { ...p, isOnline } : p
      ),
    })),

  setPendingRequests: (pendingRequests) => set({ pendingRequests }),

  addPendingRequest: (request) =>
    set((state) => {
      if (state.pendingRequests.some((r) => r.id === request.id)) return state;
      return { pendingRequests: [...state.pendingRequests, request] };
    }),

  removePendingRequest: (requestId) =>
    set((state) => ({
      pendingRequests: state.pendingRequests.filter((r) => r.id !== requestId),
    })),

  setMessages: (messages) => set({ messages }),

  addMessage: (message) =>
    set((state) => {
      if (state.messages.some((m) => m.id === message.id)) return state;
      return { messages: [...state.messages, message] };
    }),

  updateMessage: (message) =>
    set((state) => ({
      messages: state.messages.map((m) => (m.id === message.id ? message : m)),
    })),

  deleteMessage: (messageId) =>
    set((state) => ({
      messages: state.messages.filter((m) => m.id !== messageId),
    })),

  updateMessageReactions: (messageId, reactions) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === messageId ? { ...m, reactions } : m
      ),
    })),

  setFiles: (files) => set({ files }),

  addFile: (file) =>
    set((state) => {
      if (state.files.some((f) => f.id === file.id)) return state;
      return { files: [file, ...state.files] };
    }),

  removeFile: (fileId) =>
    set((state) => ({
      files: state.files.filter((f) => f.id !== fileId),
    })),

  setTypingParticipants: (typingParticipants) => set({ typingParticipants }),

  setConnected: (isConnected) => set({ isConnected }),
  setInCall: (isInCall) => set({ isInCall }),
  setAudioOnly: (audioOnly) => set({ audioOnly }),
  setClosedReason: (closedReason) => set({ closedReason }),

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  resetSession: () =>
    set({
      token: null,
      room: null,
      participant: null,
      participants: [],
      pendingRequests: [],
      messages: [],
      files: [],
      typingParticipants: [],
      pendingSession: null,
      isConnected: false,
      isInCall: false,
      audioOnly: false,
    }),
}));
