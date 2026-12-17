import { Router } from 'express';
import {
  createRoomSchema,
  roomCodeSchema,
  updateRoomSettingsSchema,
} from '@connectroom/validation';
import { requireHost, requireRoomMember } from '../../middleware/auth';
import { roomLookupRateLimiter } from '../../middleware/rateLimit';
import { getIO } from '../../sockets/io';
import * as roomsService from './rooms.service';

export const roomsRouter = Router();

// Create a new private room
roomsRouter.post('/', async (req, res, next) => {
  try {
    const parsed = createRoomSchema.parse(req.body);
    const result = await roomsService.createRoom(parsed);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Lookup room by code (rate-limited, public summary only)
roomsRouter.get('/:code', roomLookupRateLimiter, async (req, res, next) => {
  try {
    const code = roomCodeSchema.parse(req.params.code);
    const room = await roomsService.getRoomByCode(code);
    res.json({ room });
  } catch (err) {
    next(err);
  }
});

// Update room settings (host only)
roomsRouter.patch('/:id/settings', requireRoomMember, requireHost, async (req, res, next) => {
  try {
    const parsed = updateRoomSettingsSchema.parse(req.body);
    const settings = await roomsService.updateRoomSettings(req.auth!.roomId, parsed);
    getIO()?.to(`room:${req.auth!.roomId}`).emit('room:settings_updated', { settings });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

// End room and trigger complete cleanup (host only)
roomsRouter.post('/:id/end', requireRoomMember, requireHost, async (req, res, next) => {
  try {
    const roomId = req.auth!.roomId;
    const io = getIO();
    if (io) {
      io.to(`room:${roomId}`).emit('room:closed', {
        roomId,
        reason: 'Host ended the room',
      });
      io.in(`room:${roomId}`).disconnectSockets(true);
    }

    await roomsService.closeRoom(roomId, 'Host ended the room');
    res.json({ ok: true, status: 'CLOSING' });
  } catch (err) {
    next(err);
  }
});

// Leave room (participant or host)
roomsRouter.post('/:id/leave', requireRoomMember, async (req, res, next) => {
  try {
    const { roomId, participantId, jti } = req.auth!;
    const { displayName } = await roomsService.leaveRoom(roomId, participantId, jti);

    getIO()?.to(`room:${roomId}`).emit('participant:left', {
      participantId,
      displayName,
      reason: 'left',
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
