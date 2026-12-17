import '@livekit/components-styles';
import {
  ControlBar,
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  useTracks,
} from '@livekit/components-react';
import { RoomEvent, Track, VideoPresets } from 'livekit-client';
import {
  Headphones,
  LayoutGrid,
  MonitorUp,
  PhoneCall,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiClientError } from '@/services/api';
import { useRoomStore } from '@/store/useRoomStore';
import { Button } from '../ui/Button';

function MeetingGrid({
  layout,
  audioOnly,
}: {
  layout: 'gallery' | 'speaker';
  audioOnly: boolean;
}) {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false }
  );

  const visibleTracks = audioOnly
    ? tracks.filter((t) => t.source === Track.Source.ScreenShare)
    : tracks;

  if (audioOnly && visibleTracks.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <div className="h-16 w-16 rounded-full bg-[#6478F6]/15 border border-[#6478F6]/30 flex items-center justify-center text-[#6478F6] mb-4">
          <Headphones className="h-8 w-8" />
        </div>
        <h3 className="text-base font-semibold text-[#F5F6FA]">Audio-Only Mode</h3>
        <p className="text-sm text-[#9AA3B2] mt-1 max-w-sm">
          Video streams are paused to save bandwidth. Audio and screen sharing remain active.
        </p>
      </div>
    );
  }

  if (layout === 'speaker') {
    const screenTrack = visibleTracks.find(
      (t) => t.source === Track.Source.ScreenShare
    );
    const primary = screenTrack ?? visibleTracks[0];
    const others = visibleTracks.filter((t) => t !== primary);

    return (
      <div className="flex-1 flex flex-col gap-2 p-2 min-h-0">
        {primary && (
          <div className="flex-1 min-h-0 rounded-xl overflow-hidden bg-[#1B202B] border border-white/5">
            <ParticipantTile trackRef={primary} className="h-full w-full" />
          </div>
        )}
        {others.length > 0 && (
          <div className="flex gap-2 h-28 overflow-x-auto pb-1">
            {others.map((t) => (
              <div
                key={`${t.participant.identity}-${t.source}`}
                className="w-40 shrink-0 rounded-lg overflow-hidden bg-[#1B202B] border border-white/5"
              >
                <ParticipantTile trackRef={t} className="h-full w-full" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 p-2">
      <GridLayout tracks={visibleTracks} className="h-full">
        <ParticipantTile />
      </GridLayout>
    </div>
  );
}

export function VideoStage() {
  const room = useRoomStore((s) => s.room);
  const token = useRoomStore((s) => s.token);
  const participant = useRoomStore((s) => s.participant);
  const isInCall = useRoomStore((s) => s.isInCall);
  const setInCall = useRoomStore((s) => s.setInCall);
  const audioOnly = useRoomStore((s) => s.audioOnly);
  const setAudioOnly = useRoomStore((s) => s.setAudioOnly);
  const addToast = useRoomStore((s) => s.addToast);

  const [lkToken, setLkToken] = useState<string | null>(null);
  const [lkUrl, setLkUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<'gallery' | 'speaker'>('gallery');

  const joinMediaCall = useCallback(
    async (startAudioOnly = false) => {
      if (!room || !token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await api.getLiveKitToken(room.id, token);
        setLkToken(res.token);
        setLkUrl(res.url);
        setAudioOnly(startAudioOnly);
        setInCall(true);
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.message
            : 'Unable to connect to media server';
        setError(msg);
        addToast({ title: 'Media connection error', description: msg, variant: 'danger' });
      } finally {
        setLoading(false);
      }
    },
    [room, token, setAudioOnly, setInCall, addToast]
  );

  const leaveMediaCall = useCallback(() => {
    setLkToken(null);
    setLkUrl(null);
    setInCall(false);
  }, [setInCall]);

  useEffect(() => {
    if (!room) leaveMediaCall();
  }, [room, leaveMediaCall]);

  if (!room || !participant) return null;

  if (!isInCall || !lkToken || !lkUrl) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#111318]">
        <div className="max-w-md w-full rounded-2xl bg-[#1B202B] border border-white/10 p-6 sm:p-8">
          <div className="mx-auto h-14 w-14 rounded-xl bg-[#6478F6]/15 border border-[#6478F6]/30 flex items-center justify-center text-[#6478F6] mb-4">
            <Video className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold text-[#F5F6FA]">
            Ready to join the live call?
          </h2>
          <p className="text-sm text-[#9AA3B2] mt-1.5">
            Connect with adaptive HD video, crystal-clear audio, and screen sharing powered
            by LiveKit SFU.
          </p>

          {error && (
            <div className="mt-4 rounded-lg bg-[#E65B68]/10 border border-[#E65B68]/30 p-3 text-xs text-[#E65B68] flex items-center gap-2 text-left">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Button
              className="flex-1"
              loading={loading}
              onClick={() => joinMediaCall(false)}
              disabled={!room.settings.allowVideo && !room.settings.allowAudio}
            >
              <PhoneCall className="h-4 w-4" />
              Join Video Call
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              loading={loading}
              onClick={() => joinMediaCall(true)}
              disabled={!room.settings.allowAudio}
            >
              <Headphones className="h-4 w-4" />
              Audio Only
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#111318]">
      {/* Top call bar */}
      <div className="h-11 px-3 border-b border-white/10 bg-[#1B202B] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs text-[#9AA3B2]">
          <span className="h-2 w-2 rounded-full bg-[#21B881]" />
          <span className="font-medium text-[#F5F6FA]">Live Media Connected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={layout === 'gallery' ? 'primary' : 'ghost'}
            onClick={() => setLayout('gallery')}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Gallery</span>
          </Button>
          <Button
            size="sm"
            variant={layout === 'speaker' ? 'primary' : 'ghost'}
            onClick={() => setLayout('speaker')}
          >
            <MonitorUp className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Speaker</span>
          </Button>
          <Button
            size="sm"
            variant={audioOnly ? 'primary' : 'ghost'}
            onClick={() => setAudioOnly(!audioOnly)}
            title="Toggle Audio-Only mode"
          >
            {audioOnly ? (
              <VideoOff className="h-3.5 w-3.5" />
            ) : (
              <Video className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {audioOnly ? 'Audio Only' : 'HD Video'}
            </span>
          </Button>
        </div>
      </div>

      <LiveKitRoom
        token={lkToken}
        serverUrl={lkUrl}
        connect={true}
        video={!audioOnly && room.settings.allowVideo && participant.canPublishMedia}
        audio={room.settings.allowAudio && !participant.isMutedByHost}
        options={{
          adaptiveStream: true,
          dynacast: true,
          publishDefaults: {
            simulcast: true,
            videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360, VideoPresets.h720],
          },
        }}
        onDisconnected={leaveMediaCall}
        onError={(err) => {
          addToast({
            title: 'Media permission or connection issue',
            description: err.message,
            variant: 'warning',
          });
        }}
        className="lk-room-container flex-1 flex flex-col min-h-0"
      >
        <MeetingGrid layout={layout} audioOnly={audioOnly} />
        <RoomAudioRenderer />
        <div className="border-t border-white/10 bg-[#1B202B] py-1">
          <ControlBar
            variation="minimal"
            controls={{
              microphone: room.settings.allowAudio && !participant.isMutedByHost,
              camera: !audioOnly && room.settings.allowVideo && participant.canPublishMedia,
              screenShare: room.settings.allowScreenShare && participant.canShareScreen,
              leave: true,
              chat: false,
            }}
          />
        </div>
      </LiveKitRoom>
    </div>
  );
}

// Keep RoomEvent imported for tree-shaking clarity if needed
void RoomEvent;
