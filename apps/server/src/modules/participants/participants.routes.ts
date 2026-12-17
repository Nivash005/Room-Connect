import { Router } from 'express';
import { updateParticipantPermissionsSchema } from '@connectroom/validation';
import { requireHost, requireRoomMember } from '../../middleware/auth';
import { getIO } from '../../sockets/io';
import * as roomsService from '../rooms/rooms.service';
import * as participantsService from './participants.service';

export const participantsRouter = Router();

// List active participants
participantsRouter.get('/:id/participants', requireRoomMember, async (req, res, next) => {
  try {
    const participants = await roomsService.getActiveParticipants(req.auth!.roomId);
    res.json({ participants });
  } catch (err) {
    next(err);
  }
});

// Remove or ban a participant (host only)
participantsRouter.delete(
  '/:id/participants/:participantId',
  requireRoomMember,
  requireHost,
  async (req, res, next) => {
    try {
      const roomId = req.auth!.roomId;
      const targetId = String(req.params.participantId);
      const ban = req.query.ban === 'true';

      const { displayName } = await participantsService.removeOrBanParticipant(
        roomId,
        targetId,
        ban
      );

      const io = getIO();
      if (io) {
        io.to(`participant:${targetId}`).emit('participant:kicked', {
          roomId,
          banned: ban,
          reason: ban
            ? 'You were removed and banned from this room by the host.'
            : 'You were removed from this room by the host.',
        });
        io.in(`participant:${targetId}`).disconnectSockets(true);

        io.to(`room:${roomId}`).emit('participant:left', {
          participantId: targetId,
          displayName,
          reason: ban ? 'banned' : 'removed',
        });
      }

      res.json({ ok: true, banned: ban });
    } catch (err) {
      next(err);
    }
  }
);

// Update participant media/mute permissions (host only)
participantsRouter.patch(
  '/:id/participants/:participantId',
  requireRoomMember,
  requireHost,
  async (req, res, next) => {
    try {
      const parsed = updateParticipantPermissionsSchema.parse(req.body);
      const updated = await participantsService.updateParticipantPermissions(
        req.auth!.roomId,
        String(req.params.participantId),
        parsed
      );

      getIO()?.to(`room:${req.auth!.roomId}`).emit('participant:updated', updated);
      res.json({ participant: updated });
    } catch (err) {
      next(err);
    }
  }
);
