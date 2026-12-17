import {
  Check,
  Copy,
  Files,
  Hand,
  LogOut,
  MessageSquare,
  Power,
  Settings,
  Users,
  Video,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChatPanel } from '@/components/room/ChatPanel';
import { FilesPanel } from '@/components/room/FilesPanel';
import { ParticipantsPanel } from '@/components/room/ParticipantsPanel';
import { RoomSettingsModal } from '@/components/room/RoomSettingsModal';
import { VideoStage } from '@/components/room/VideoStage';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Logo } from '@/components/ui/Logo';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import { connectSocket, disconnectSocket, getSocket } from '@/services/socket';
import { useRoomStore } from '@/store/useRoomStore';

type MobileTab = 'video' | 'chat' | 'people' | 'files';
type LeftTab = 'people' | 'files';

export function RoomPage() {
  const { id: paramRoomId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const token = useRoomStore((s) => s.token);
  const room = useRoomStore((s) => s.room);
  const participant = useRoomStore((s) => s.participant);
  const pendingRequests = useRoomStore((s) => s.pendingRequests);
  const isConnected = useRoomStore((s) => s.isConnected);

  const setConnected = useRoomStore((s) => s.setConnected);
  const setParticipants = useRoomStore((s) => s.setParticipants);
  const upsertParticipant = useRoomStore((s) => s.upsertParticipant);
  const removeParticipant = useRoomStore((s) => s.removeParticipant);
  const setParticipantPresence = useRoomStore((s) => s.setParticipantPresence);
  const setPendingRequests = useRoomStore((s) => s.setPendingRequests);
  const addPendingRequest = useRoomStore((s) => s.addPendingRequest);
  const setMessages = useRoomStore((s) => s.setMessages);
  const addMessage = useRoomStore((s) => s.addMessage);
  const updateMessage = useRoomStore((s) => s.updateMessage);
  const deleteMessage = useRoomStore((s) => s.deleteMessage);
  const updateMessageReactions = useRoomStore((s) => s.updateMessageReactions);
  const setFiles = useRoomStore((s) => s.setFiles);
  const addFile = useRoomStore((s) => s.addFile);
  const removeFile = useRoomStore((s) => s.removeFile);
  const setTypingParticipants = useRoomStore((s) => s.setTypingParticipants);
  const updateRoomSettings = useRoomStore((s) => s.updateRoomSettings);
  const setClosedReason = useRoomStore((s) => s.setClosedReason);
  const addToast = useRoomStore((s) => s.addToast);
  const resetSession = useRoomStore((s) => s.resetSession);

  const [copied, setCopied] = useState(false);
  const [leftTab, setLeftTab] = useState<LeftTab>('people');
  const [mobileTab, setMobileTab] = useState<MobileTab>('video');
  const [showLeftDesktop, setShowLeftDesktop] = useState(true);
  const [showChatDesktop, setShowChatDesktop] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    if (!token || !room || !participant || (paramRoomId && paramRoomId !== room.id)) {
      navigate('/join', { replace: true });
      return;
    }

    const socket = connectSocket(token);

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('room:join', { roomId: room.id }, (res) => {
        if (!res.ok) {
          addToast({
            title: 'Room join issue',
            description: res.error ?? 'Could not join room',
            variant: 'danger',
          });
        }
      });
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('room:joined', (payload) => {
      setParticipants(payload.participants);
    });

    socket.on('message:new', addMessage);
    socket.on('message:updated', updateMessage);
    socket.on('message:deleted', ({ messageId }) => deleteMessage(messageId));
    socket.on('message:reaction', ({ messageId, reactions }) =>
      updateMessageReactions(messageId, reactions)
    );
    socket.on('typing:update', ({ typingParticipants }) =>
      setTypingParticipants(typingParticipants)
    );

    socket.on('participant:joined', (p) => {
      upsertParticipant(p);
      addToast({ title: `${p.displayName} joined the room`, variant: 'info' });
    });

    socket.on('participant:left', ({ participantId, displayName, reason }) => {
      removeParticipant(participantId);
      addToast({
        title: `${displayName} ${reason === 'banned' ? 'was banned' : reason === 'removed' ? 'was removed' : 'left'}`,
        variant: 'info',
      });
    });

    socket.on('participant:updated', upsertParticipant);
    socket.on('participant:presence', ({ participantId, isOnline }) =>
      setParticipantPresence(participantId, isOnline)
    );

    socket.on('participant:kicked', ({ reason }) => {
      disconnectSocket();
      resetSession();
      setClosedReason(reason);
      navigate('/closed', { replace: true });
    });

    socket.on('join:requested', (req) => {
      addPendingRequest(req);
      addToast({
        title: 'New join request',
        description: `${req.displayName} is waiting for approval`,
        variant: 'warning',
      });
    });

    socket.on('file:uploaded', addFile);
    socket.on('file:deleted', ({ fileId }) => removeFile(fileId));
    socket.on('room:settings_updated', ({ settings }) => updateRoomSettings(settings));

    socket.on('room:closed', ({ reason }) => {
      disconnectSocket();
      resetSession();
      setClosedReason(reason);
      navigate('/closed', { replace: true });
    });

    // Hydrate initial messages, files, and (for host) pending requests
    api.listMessages(room.id, token).then((r) => setMessages(r.messages)).catch(() => {});
    api.listFiles(room.id, token).then((r) => setFiles(r.files)).catch(() => {});
    if (participant.role === 'HOST') {
      api
        .listJoinRequests(room.id, token)
        .then((r) => setPendingRequests(r.requests))
        .catch(() => {});
    }

    return () => {
      disconnectSocket();
    };
  }, [room?.id, token]);

  if (!room || !participant || !token) return null;

  const isHost = participant.role === 'HOST';

  const copyCode = async () => {
    await navigator.clipboard.writeText(room.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleHand = () => {
    getSocket()?.emit('participant:raise_hand', {
      roomId: room.id,
      raised: !participant.isHandRaised,
    });
  };

  const handleLeave = async () => {
    setActionLoading(true);
    try {
      await api.leaveRoom(room.id, token);
    } catch {
      // proceed with client cleanup even if already closed
    } finally {
      disconnectSocket();
      resetSession();
      setActionLoading(false);
      navigate('/', { replace: true });
    }
  };

  const handleEndRoom = async () => {
    setActionLoading(true);
    try {
      await api.endRoom(room.id, token);
      disconnectSocket();
      resetSession();
      setClosedReason('You ended the room and wiped all room data.');
      navigate('/closed', { replace: true });
    } catch (err) {
      addToast({
        title: 'Could not end room',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'danger',
      });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#111318] flex flex-col">
      {/* Top Header */}
      <header className="h-14 px-3 sm:px-4 border-b border-white/10 bg-[#1B202B] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Logo compact />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-[#F5F6FA] truncate">
              {room.title}
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-[#9AA3B2]">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  isConnected ? 'bg-[#21B881]' : 'bg-[#F0AD4E]'
                )}
              />
              <span>{isConnected ? 'Connected' : 'Reconnecting...'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={copyCode}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#202633] border border-white/10 hover:border-white/20 text-xs font-mono text-[#F5F6FA]"
            title="Copy room code"
          >
            <span>{room.code}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#21B881]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#9AA3B2]" />
            )}
          </button>

          {isHost && (
            <Button
              size="icon"
              variant="secondary"
              className="h-8 w-8"
              onClick={() => setSettingsOpen(true)}
              title="Room settings"
            >
              <Settings className="h-4 w-4" />
            </Button>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Left Sidebar */}
        {showLeftDesktop && (
          <aside className="hidden lg:flex w-72 border-r border-white/10 bg-[#1B202B] flex-col shrink-0 min-h-0">
            <div className="h-11 px-2 border-b border-white/10 flex items-center gap-1 shrink-0">
              <button
                onClick={() => setLeftTab('people')}
                className={cn(
                  'flex-1 h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
                  leftTab === 'people'
                    ? 'bg-[#202633] text-[#F5F6FA]'
                    : 'text-[#9AA3B2] hover:text-[#F5F6FA]'
                )}
              >
                <Users className="h-3.5 w-3.5" />
                People
                {isHost && pendingRequests.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#F0AD4E] text-[#111318] text-[10px] font-bold">
                    {pendingRequests.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setLeftTab('files')}
                className={cn(
                  'flex-1 h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
                  leftTab === 'files'
                    ? 'bg-[#202633] text-[#F5F6FA]'
                    : 'text-[#9AA3B2] hover:text-[#F5F6FA]'
                )}
              >
                <Files className="h-3.5 w-3.5" />
                Files
              </button>
            </div>
            <div className="flex-1 min-h-0">
              {leftTab === 'people' ? <ParticipantsPanel /> : <FilesPanel />}
            </div>
          </aside>
        )}

        {/* Center Content (Desktop: always VideoStage; Mobile: active tab) */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <div
            className={cn(
              'flex-1 flex flex-col min-h-0',
              mobileTab !== 'video' && 'hidden lg:flex'
            )}
          >
            <VideoStage />
          </div>

          {mobileTab === 'chat' && (
            <div className="flex-1 flex flex-col min-h-0 lg:hidden">
              <ChatPanel />
            </div>
          )}
          {mobileTab === 'people' && (
            <div className="flex-1 flex flex-col min-h-0 lg:hidden bg-[#1B202B]">
              <ParticipantsPanel />
            </div>
          )}
          {mobileTab === 'files' && (
            <div className="flex-1 flex flex-col min-h-0 lg:hidden bg-[#1B202B]">
              <FilesPanel />
            </div>
          )}
        </main>

        {/* Desktop Right Sidebar (Chat) */}
        {showChatDesktop && (
          <aside className="hidden lg:flex w-80 xl:w-96 border-l border-white/10 flex-col shrink-0 min-h-0">
            <ChatPanel />
          </aside>
        )}
      </div>

      {/* Bottom Toolbar */}
      <footer className="h-14 px-3 border-t border-white/10 bg-[#1B202B] flex items-center justify-between gap-2 shrink-0">
        {/* Mobile Tab Navigation */}
        <div className="flex lg:hidden items-center gap-1 flex-1">
          <Button
            size="sm"
            variant={mobileTab === 'video' ? 'primary' : 'ghost'}
            className="flex-1 px-2"
            onClick={() => setMobileTab('video')}
          >
            <Video className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant={mobileTab === 'chat' ? 'primary' : 'ghost'}
            className="flex-1 px-2"
            onClick={() => setMobileTab('chat')}
          >
            <MessageSquare className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant={mobileTab === 'people' ? 'primary' : 'ghost'}
            className="flex-1 px-2 relative"
            onClick={() => setMobileTab('people')}
          >
            <Users className="h-4 w-4" />
            {isHost && pendingRequests.length > 0 && (
              <span className="absolute top-1 right-2 h-2 w-2 rounded-full bg-[#F0AD4E]" />
            )}
          </Button>
          <Button
            size="sm"
            variant={mobileTab === 'files' ? 'primary' : 'ghost'}
            className="flex-1 px-2"
            onClick={() => setMobileTab('files')}
          >
            <Files className="h-4 w-4" />
          </Button>
        </div>

        {/* Desktop Left Controls */}
        <div className="hidden lg:flex items-center gap-2">
          <Button
            size="sm"
            variant={showLeftDesktop ? 'secondary' : 'ghost'}
            onClick={() => setShowLeftDesktop(!showLeftDesktop)}
          >
            <Users className="h-4 w-4" />
            Participants & Files
          </Button>
          <Button
            size="sm"
            variant={showChatDesktop ? 'secondary' : 'ghost'}
            onClick={() => setShowChatDesktop(!showChatDesktop)}
          >
            <MessageSquare className="h-4 w-4" />
            Chat
          </Button>
        </div>

        {/* Shared Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant={participant.isHandRaised ? 'primary' : 'secondary'}
            onClick={toggleHand}
            title="Raise or lower hand"
          >
            <Hand className="h-4 w-4" />
            <span className="hidden sm:inline">
              {participant.isHandRaised ? 'Lower Hand' : 'Raise Hand'}
            </span>
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => setConfirmLeaveOpen(true)}
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Leave</span>
          </Button>

          {isHost && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setConfirmEndOpen(true)}
            >
              <Power className="h-4 w-4" />
              <span className="hidden sm:inline">End Room</span>
            </Button>
          )}
        </div>
      </footer>

      <RoomSettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />

      <ConfirmDialog
        open={confirmLeaveOpen}
        onOpenChange={setConfirmLeaveOpen}
        title="Leave Room?"
        description="Your current session will end. You can request to join again while the room remains active."
        confirmLabel="Leave Room"
        variant="primary"
        loading={actionLoading}
        onConfirm={handleLeave}
      />

      <ConfirmDialog
        open={confirmEndOpen}
        onOpenChange={setConfirmEndOpen}
        title="End Room & Delete All Data?"
        description="This will immediately disconnect all participants, revoke all access, and permanently delete all messages and shared files."
        confirmLabel="End & Wipe Room"
        variant="danger"
        loading={actionLoading}
        onConfirm={handleEndRoom}
      />
    </div>
  );
}
