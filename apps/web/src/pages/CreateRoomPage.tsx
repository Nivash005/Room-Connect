import { createRoomSchema } from '@connectroom/validation';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { api, ApiClientError } from '@/services/api';
import { useRoomStore } from '@/store/useRoomStore';

const formSchema = createRoomSchema.pick({
  displayName: true,
  title: true,
  description: true,
  maxParticipants: true,
});

type FormValues = z.infer<typeof formSchema>;

export function CreateRoomPage() {
  const navigate = useNavigate();
  const setSession = useRoomStore((s) => s.setSession);
  const addToast = useRoomStore((s) => s.addToast);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      displayName: '',
      title: '',
      description: '',
      maxParticipants: 50,
    },
  });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const res = await api.createRoom({
        displayName: values.displayName,
        title: values.title || undefined,
        description: values.description || undefined,
        maxParticipants: values.maxParticipants,
      });

      setSession({
        token: res.token,
        room: res.room,
        participant: res.participant,
      });

      addToast({
        title: 'Room created',
        description: `Share code ${res.room.code} with your guests.`,
        variant: 'success',
      });

      navigate(`/room/${res.room.id}`);
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Failed to create room'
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
            <ShieldCheck className="h-5 w-5 text-[#6478F6]" />
            <h1 className="text-xl font-semibold text-[#F5F6FA]">Create a Private Room</h1>
          </div>
          <p className="text-sm text-[#9AA3B2] mb-6">
            You will receive a unique room code and full host moderation controls.
          </p>

          {serverError && (
            <div className="mb-4 rounded-lg bg-[#E65B68]/10 border border-[#E65B68]/30 p-3 text-xs text-[#E65B68]">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label="Your Display Name"
              placeholder="e.g. Alex Morgan"
              error={errors.displayName?.message}
              {...register('displayName')}
            />

            <Input
              label="Room Title (Optional)"
              placeholder="e.g. Design Sync"
              error={errors.title?.message}
              {...register('title')}
            />

            <Input
              label="Description (Optional)"
              placeholder="What is this room for?"
              error={errors.description?.message}
              {...register('description')}
            />

            <Input
              label="Max Participants"
              type="number"
              min={2}
              max={100}
              error={errors.maxParticipants?.message}
              {...register('maxParticipants', { valueAsNumber: true })}
            />

            <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
              Create Room
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
