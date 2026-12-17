import { Router } from 'express';
import { env } from '../../config/env';
import { query } from '../../database/pool';
import { requireRoomMember } from '../../middleware/auth';
import { createLiveKitParticipantToken, isLiveKitConfigured } from '../../services/livekit';
import { Errors } from '../../utils/errors';

export const livekitRouter = Router();

livekitRouter.post('/:id/livekit-token', requireRoomMember, async (req, res, next) => {
  try {
    if (!isLiveKitConfigured()) {
      throw Errors.internal(
        'LiveKit is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET.'
      );
    }

    const { roomId, participantId, displayName, role } = req.auth!;
    const pRes = await query<{
      can_publish_media: boolean;
      can_share_screen: boolean;
    }>(
      'SELECT can_publish_media, can_share_screen FROM participants WHERE id = $1 AND room_id = $2',
      [participantId, roomId]
    );
    const perms = pRes.rows[0];
    if (!perms) {
      throw Errors.notFound('Participant not found');
    }

    const token = await createLiveKitParticipantToken({
      roomId,
      participantId,
      displayName,
      role,
      canPublishMedia: perms.can_publish_media,
      canShareScreen: perms.can_share_screen,
    });

    res.json({
      token,
      url: env.LIVEKIT_URL,
      roomName: roomId,
      participantIdentity: participantId,
    });
  } catch (err) {
    next(err);
  }
});
