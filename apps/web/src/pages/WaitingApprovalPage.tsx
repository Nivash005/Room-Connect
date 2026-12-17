import { Clock, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { api } from '@/services/api';
import { connectSocket, disconnectSocket } from '@/services/socket';
import { useRoomStore } from '@/store/useRoomStore';

export function WaitingApprovalPage() {
  const navigate = useNavigate();
  const pendingSession = useRoomStore((s) => s.pendingSession);
  const setSession = useRoomStore((s) => s.setSession);
  const setPendingSession = useRoomStore((s) => s.setPendingSession);
  const setClosedReason = useRoomStore((s) => s.setClosedReason);
  const [cancelling, setCancelling] = useState(false);
  const resolvedRef = useRef(false);

  useEffect(() => {
    if (!pendingSession) {
      if (!resolvedRef.current) {
        navigate('/join', { replace: true });
      }
      return;
    }

    const handleApproved = (payload: {
      token: string;
      room: Parameters<typeof setSession>[0]['room'];
      participant: Parameters<typeof setSession>[0]['participant'];
    }) => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;
      disconnectSocket();
      setSession({
        token: payload.token,
        room: payload.room,
        participant: payload.participant,
      });
      navigate(`/room/${payload.room.id}`, { replace: true });
    };

    const handleRejected = () => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;
      disconnectSocket();
      setPendingSession(null);
      navigate('/rejected', { replace: true });
    };

    const handleClosed = (reason: string) => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;
      disconnectSocket();
      setPendingSession(null);
      setClosedReason(reason);
      navigate('/closed', { replace: true });
    };

    const socket = connectSocket(pendingSession.pendingToken);
    socket.on('join:approved', handleApproved);
    socket.on('join:rejected', handleRejected);
    socket.on('room:closed', (payload) => handleClosed(payload.reason));

    // Polling fallback in case Socket.IO event arrived before handshake completed
    const pollInterval = window.setInterval(async () => {
      if (resolvedRef.current) return;
      try {
        const res = await api.checkJoinRequestStatus(
          pendingSession.requestId,
          pendingSession.pendingToken
        );
        if (res.status === 'APPROVED' && res.session) {
          handleApproved(res.session);
        } else if (res.status === 'REJECTED') {
          handleRejected();
        } else if (res.status === 'CLOSED') {
          handleClosed('Room is closed');
        }
      } catch {
        // ignore transient network errors while polling
      }
    }, 2500);

    return () => {
      window.clearInterval(pollInterval);
      socket.off('join:approved');
      socket.off('join:rejected');
      socket.off('room:closed');
    };
  }, [pendingSession, navigate, setSession, setPendingSession, setClosedReason]);

  if (!pendingSession) return null;

  const handleCancel = async () => {
    resolvedRef.current = true;
    setCancelling(true);
    try {
      await api.cancelJoinRequest(pendingSession.requestId, pendingSession.pendingToken);
    } catch {
      // ignore if already resolved
    } finally {
      disconnectSocket();
      setPendingSession(null);
      setCancelling(false);
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-[#111318] flex flex-col">
      <header className="h-16 px-6 border-b border-white/10 flex items-center justify-center">
        <Logo />
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#1B202B] border border-white/10 p-8 text-center shadow-xl">
          <div className="mx-auto h-14 w-14 rounded-full bg-[#6478F6]/15 border border-[#6478F6]/30 flex items-center justify-center text-[#6478F6] mb-5">
            <Clock className="h-7 w-7 animate-pulse" />
          </div>

          <h1 className="text-xl font-semibold text-[#F5F6FA]">
            Waiting for Host Approval
          </h1>
          <p className="text-sm text-[#9AA3B2] mt-2">
            Your request to join{' '}
            <span className="text-[#F5F6FA] font-medium">{pendingSession.roomTitle}</span>{' '}
            (<span className="font-mono">{pendingSession.roomCode}</span>) as{' '}
            <span className="text-[#F5F6FA] font-medium">{pendingSession.displayName}</span>{' '}
            has been sent.
          </p>

          <div className="mt-6 rounded-lg bg-[#202633] border border-white/10 p-3 flex items-center gap-2.5 text-left text-xs text-[#9AA3B2]">
            <ShieldAlert className="h-4 w-4 text-[#6478F6] shrink-0" />
            <span>You will enter the room automatically as soon as the host approves.</span>
          </div>

          <Button
            variant="secondary"
            className="w-full mt-6"
            loading={cancelling}
            onClick={handleCancel}
          >
            Cancel Request
          </Button>
        </div>
      </main>
    </div>
  );
}
