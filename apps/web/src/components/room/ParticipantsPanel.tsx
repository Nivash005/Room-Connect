import {
  Ban,
  Check,
  Crown,
  Hand,
  Mic,
  MicOff,
  UserMinus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { cn, getInitials } from '@/lib/utils';
import { api, ApiClientError } from '@/services/api';
import { useRoomStore } from '@/store/useRoomStore';
import { Button } from '../ui/Button';

export function ParticipantsPanel() {
  const room = useRoomStore((s) => s.room);
  const token = useRoomStore((s) => s.token);
  const self = useRoomStore((s) => s.participant);
  const participants = useRoomStore((s) => s.participants);
  const pendingRequests = useRoomStore((s) => s.pendingRequests);
  const removePendingRequest = useRoomStore((s) => s.removePendingRequest);
  const addToast = useRoomStore((s) => s.addToast);

  const [busyId, setBusyId] = useState<string | null>(null);

  if (!room || !self || !token) return null;
  const isHost = self.role === 'HOST';

  const handleApprove = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await api.approveJoinRequest(room.id, requestId, token);
      removePendingRequest(requestId);
      addToast({ title: 'Participant approved', variant: 'success' });
    } catch (err) {
      addToast({
        title: 'Approval failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await api.rejectJoinRequest(room.id, requestId, token);
      removePendingRequest(requestId);
    } catch (err) {
      addToast({
        title: 'Rejection failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMute = async (targetId: string, currentlyMuted: boolean) => {
    setBusyId(targetId);
    try {
      await api.updateParticipantPermissions(
        room.id,
        targetId,
        { isMutedByHost: !currentlyMuted },
        token
      );
    } catch (err) {
      addToast({
        title: 'Action failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleKick = async (targetId: string, ban: boolean) => {
    setBusyId(targetId);
    try {
      await api.removeParticipant(room.id, targetId, ban, token);
      addToast({
        title: ban ? 'Participant banned' : 'Participant removed',
        variant: 'info',
      });
    } catch (err) {
      addToast({
        title: 'Action failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4">
      {/* Host Join Requests Queue */}
      {isHost && pendingRequests.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#F0AD4E]">
              Pending Requests ({pendingRequests.length})
            </span>
          </div>
          <div className="space-y-2">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-lg bg-[#202633] border border-[#F0AD4E]/30 p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F5F6FA] truncate">
                    {req.displayName}
                  </p>
                  <p className="text-[11px] text-[#9AA3B2]">Wants to join</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="icon"
                    variant="success"
                    className="h-8 w-8"
                    disabled={busyId === req.id}
                    onClick={() => handleApprove(req.id)}
                    title="Approve"
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="danger"
                    className="h-8 w-8"
                    disabled={busyId === req.id}
                    onClick={() => handleReject(req.id)}
                    title="Reject"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Participants */}
      <div className="space-y-2">
        <div className="px-1 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#9AA3B2]">
            Participants ({participants.length}/{room.maxParticipants})
          </span>
        </div>

        <div className="space-y-1.5">
          {participants.map((p) => (
            <div
              key={p.id}
              className="rounded-lg bg-[#202633]/70 hover:bg-[#202633] border border-white/5 p-2.5 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative shrink-0">
                  <div className="h-8 w-8 rounded-full bg-[#111318] border border-white/10 flex items-center justify-center text-xs font-semibold text-[#F5F6FA]">
                    {getInitials(p.displayName)}
                  </div>
                  <span
                    className={cn(
                      'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#202633]',
                      p.isOnline ? 'bg-[#21B881]' : 'bg-[#9AA3B2]/50'
                    )}
                    title={p.isOnline ? 'Online' : 'Offline'}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-[#F5F6FA] truncate">
                      {p.displayName}
                      {p.id === self.id ? ' (You)' : ''}
                    </span>
                    {p.role === 'HOST' && (
                      <Crown className="h-3.5 w-3.5 text-[#F0AD4E] shrink-0" />
                    )}
                    {p.isHandRaised && (
                      <Hand className="h-3.5 w-3.5 text-[#6478F6] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[#9AA3B2]">
                    {p.isMutedByHost ? 'Muted by host' : p.isOnline ? 'Online' : 'Reconnecting'}
                  </p>
                </div>
              </div>

              {isHost && p.id !== self.id && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    disabled={busyId === p.id}
                    onClick={() => handleToggleMute(p.id, p.isMutedByHost)}
                    className="p-1.5 rounded-md hover:bg-white/10 text-[#9AA3B2] hover:text-[#F5F6FA]"
                    title={p.isMutedByHost ? 'Unmute' : 'Mute'}
                  >
                    {p.isMutedByHost ? (
                      <MicOff className="h-3.5 w-3.5 text-[#E65B68]" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    disabled={busyId === p.id}
                    onClick={() => handleKick(p.id, false)}
                    className="p-1.5 rounded-md hover:bg-white/10 text-[#9AA3B2] hover:text-[#F0AD4E]"
                    title="Remove from room"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    disabled={busyId === p.id}
                    onClick={() => handleKick(p.id, true)}
                    className="p-1.5 rounded-md hover:bg-white/10 text-[#9AA3B2] hover:text-[#E65B68]"
                    title="Ban from room"
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
