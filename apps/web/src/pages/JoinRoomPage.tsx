import { RoomSummary } from '@connectroom/shared-types';
import { joinRequestSchema } from '@connectroom/validation';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, KeyRound, Users } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { api, ApiClientError } from '@/services/api';
import { useRoomStore } from '@/store/useRoomStore';

type FormValues = z.infer<typeof joinRequestSchema>;

export function JoinRoomPage() {
  const navigate = useNavigate();
  const setPendingSession = useRoomStore((s) => s.setPendingSession);
  const [previewRoom, setPreviewRoom] = useState<RoomSummary | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(joinRequestSchema),
    defaultValues: { code: '', displayName: '' },
  });

  const handleCodeBlur = async (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!/^CR-[A-Z2-9]{6}$/.test(normalized)) {
      setPreviewRoom(null);
      return;
    }
    try {
      const { room } = await api.lookupRoom(normalized);
      setPreviewRoom(room);
      setServerError(null);
    } catch (err) {
      setPreviewRoom(null);
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      }
    }
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const res = await api.submitJoinRequest({
        code: values.code.toUpperCase(),
        displayName: values.displayName,
      });

      setPendingSession({
        requestId: res.requestId,
        roomId: res.roomId,
        roomCode: res.roomCode,
        roomTitle: res.roomTitle,
        pendingToken: res.pendingToken,
        displayName: values.displayName,
      });

      navigate('/waiting');
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Unable to send join request'
      );
    }
  };

  return (
    <div className="min-h-screen bg-[#111318] flex flex-col">
      <header className="h-16 px-4 sm:px-6 border-b border-white/10 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-[#9AA3B2] hover:text-[#F5F6FA]">
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
        <Logo />
        <div className="w-14" />
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#1B202B] border border-white/10 p-6 sm:p-8 shadow-xl">
          <div className="flex items-center gap-2.5 mb-2">
            <KeyRound className="h-5 w-5 text-[#6478F6]" />
            <h1 className="text-xl font-semibold text-[#F5F6FA]">Join a Private Room</h1>
          </div>
          <p className="text-sm text-[#9AA3B2] mb-6">
            Enter the room code shared by your host and your display name.
          </p>

          {serverError && (
            <div className="mb-4 rounded-lg bg-[#E65B68]/10 border border-[#E65B68]/30 p-3 text-xs text-[#E65B68]">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label="Room Code"
              placeholder="CR-82K9XP"
              className="font-mono uppercase tracking-wider"
              error={errors.code?.message}
              {...register('code', {
                onChange: (e) => {
                  const val = e.target.value.toUpperCase();
                  setValue('code', val);
                },
                onBlur: (e) => handleCodeBlur(e.target.value),
              })}
            />

            {previewRoom && (
              <div className="rounded-lg bg-[#202633] border border-[#21B881]/30 p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-[#F5F6FA]">{previewRoom.title}</p>
                  <p className="text-xs text-[#9AA3B2]">Room is active</p>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs text-[#21B881]">
                  <Users className="h-3.5 w-3.5" />
                  {previewRoom.participantCount}/{previewRoom.maxParticipants}
                </div>
              </div>
            )}

            <Input
              label="Your Display Name"
              placeholder="e.g. Jordan Lee"
              error={errors.displayName?.message}
              {...register('displayName')}
            />

            <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
              Request Access
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
