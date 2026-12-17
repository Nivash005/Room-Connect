import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { ParticipantRole } from '@connectroom/shared-types';
import { env } from '../config/env';
import { logger } from '../config/logger';

export function isLiveKitConfigured(): boolean {
  return Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);
}

function getRoomServiceClient(): RoomServiceClient | null {
  if (!isLiveKitConfigured()) return null;
  const httpUrl = env.LIVEKIT_URL.replace(/^wss:\/\//i, 'https://').replace(
    /^ws:\/\//i,
    'http://'
  );
  return new RoomServiceClient(httpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
}

export async function createLiveKitParticipantToken(params: {
  roomId: string;
  participantId: string;
  displayName: string;
  role: ParticipantRole;
  canPublishMedia: boolean;
  canShareScreen: boolean;
}): Promise<string> {
  if (!isLiveKitConfigured()) {
    throw new Error('LiveKit is not configured on the server');
  }

  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: params.participantId,
    name: params.displayName,
    ttl: '2h',
    metadata: JSON.stringify({ role: params.role }),
  });

  const canPublish = params.role === 'HOST' || params.canPublishMedia;

  at.addGrant({
    room: params.roomId,
    roomJoin: true,
    canPublish,
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: params.role === 'HOST',
    roomRecord: false,
  });

  return at.toJwt();
}

export async function removeLiveKitParticipant(
  roomId: string,
  participantId: string
): Promise<void> {
  const client = getRoomServiceClient();
  if (!client) return;
  try {
    await client.removeParticipant(roomId, participantId);
  } catch (err) {
    logger.warn({ err, roomId, participantId }, 'LiveKit removeParticipant skipped/failed');
  }
}

export async function muteLiveKitParticipantAudio(
  roomId: string,
  participantId: string,
  muted: boolean
): Promise<void> {
  const client = getRoomServiceClient();
  if (!client) return;
  try {
    const participant = await client.getParticipant(roomId, participantId);
    for (const track of participant.tracks) {
      if (track.type === 0 /* AUDIO */) {
        await client.mutePublishedTrack(roomId, participantId, track.sid, muted);
      }
    }
  } catch (err) {
    logger.warn({ err, roomId, participantId }, 'LiveKit mute track skipped/failed');
  }
}

export async function deleteLiveKitRoom(roomId: string): Promise<void> {
  const client = getRoomServiceClient();
  if (!client) return;
  try {
    await client.deleteRoom(roomId);
  } catch (err) {
    logger.warn({ err, roomId }, 'LiveKit deleteRoom skipped/failed (may already be empty)');
  }
}
