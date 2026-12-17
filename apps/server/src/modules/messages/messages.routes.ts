import { Router } from 'express';
import { sendMessageSchema } from '@connectroom/validation';
import { requireRoomMember } from '../../middleware/auth';
import { getIO } from '../../sockets/io';
import * as messagesService from './messages.service';

export const messagesRouter = Router();

messagesRouter.get('/:id/messages', requireRoomMember, async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 200);
    const messages = await messagesService.listRoomMessages(req.auth!.roomId, limit);
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

messagesRouter.post('/:id/messages', requireRoomMember, async (req, res, next) => {
  try {
    const parsed = sendMessageSchema.parse(req.body);
    const message = await messagesService.createMessage({
      roomId: req.auth!.roomId,
      senderId: req.auth!.participantId,
      content: parsed.content,
      messageType: parsed.messageType,
      replyToId: parsed.replyToId,
    });

    getIO()?.to(`room:${req.auth!.roomId}`).emit('message:new', message);
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
});
