import { RoomSettings } from '@connectroom/shared-types';
import * as Dialog from '@radix-ui/react-dialog';
import * as Switch from '@radix-ui/react-switch';
import { X } from 'lucide-react';
import { useState } from 'react';
import { api, ApiClientError } from '@/services/api';
import { useRoomStore } from '@/store/useRoomStore';

interface RoomSettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SETTING_LABELS: Array<{ key: keyof RoomSettings; label: string; desc: string }> = [
  { key: 'allowVideo', label: 'Allow Video', desc: 'Participants can enable their camera' },
  { key: 'allowAudio', label: 'Allow Audio', desc: 'Participants can unmute their microphone' },
  { key: 'allowScreenShare', label: 'Allow Screen Share', desc: 'Participants can share their screen' },
  { key: 'allowFileSharing', label: 'Allow File Sharing', desc: 'Participants can upload files' },
  { key: 'allowChat', label: 'Allow Chat', desc: 'Participants can send text messages' },
  { key: 'muteOnJoin', label: 'Mute on Join', desc: 'Automatically mute new participants' },
];

export function RoomSettingsModal({ open, onOpenChange }: RoomSettingsModalProps) {
  const room = useRoomStore((s) => s.room);
  const token = useRoomStore((s) => s.token);
  const updateRoomSettings = useRoomStore((s) => s.updateRoomSettings);
  const addToast = useRoomStore((s) => s.addToast);
  const [saving, setSaving] = useState(false);

  if (!room || !token) return null;

  const toggleSetting = async (key: keyof RoomSettings, value: boolean) => {
    setSaving(true);
    try {
      const { settings } = await api.updateRoomSettings(room.id, { [key]: value }, token);
      updateRoomSettings(settings);
    } catch (err) {
      addToast({
        title: 'Failed to update settings',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl bg-[#202633] border border-white/10 p-6 shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <Dialog.Title className="text-base font-semibold text-[#F5F6FA]">
              Room Settings
            </Dialog.Title>
            <Dialog.Close asChild>
              <button className="text-[#9AA3B2] hover:text-[#F5F6FA]">
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 space-y-4">
            {SETTING_LABELS.map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#F5F6FA]">{item.label}</p>
                  <p className="text-xs text-[#9AA3B2]">{item.desc}</p>
                </div>
                <Switch.Root
                  checked={room.settings[item.key]}
                  disabled={saving}
                  onCheckedChange={(checked) => toggleSetting(item.key, checked)}
                  className="w-10 h-6 rounded-full bg-[#111318] border border-white/10 data-[state=checked]:bg-[#6478F6] transition-colors relative shrink-0"
                >
                  <Switch.Thumb className="block w-4 h-4 rounded-full bg-white transition-transform translate-x-1 data-[state=checked]:translate-x-5" />
                </Switch.Root>
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
