import { Router } from 'express';
import { completeUploadSchema, requestUploadUrlSchema } from '@connectroom/validation';
import { requireRoomMember } from '../../middleware/auth';
import { uploadRateLimiter } from '../../middleware/rateLimit';
import { getIO } from '../../sockets/io';
import { Errors } from '../../utils/errors';
import * as filesService from './files.service';

export const filesRouter = Router();

// List room files
filesRouter.get('/room/:roomId', requireRoomMember, async (req, res, next) => {
  try {
    const files = await filesService.listRoomFiles(req.auth!.roomId);
    res.json({ files });
  } catch (err) {
    next(err);
  }
});

// Request signed S3 upload URL
filesRouter.post('/upload-url', uploadRateLimiter, requireRoomMember, async (req, res, next) => {
  try {
    const parsed = requestUploadUrlSchema.parse(req.body);
    if (parsed.roomId !== req.auth!.roomId) {
      throw Errors.forbidden('Token does not match target room');
    }

    const result = await filesService.requestUploadUrl({
      roomId: req.auth!.roomId,
      participantId: req.auth!.participantId,
      fileName: parsed.fileName,
      mimeType: parsed.mimeType,
      fileSize: parsed.fileSize,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Confirm upload completion & verify file signature
filesRouter.post('/complete', requireRoomMember, async (req, res, next) => {
  try {
    const parsed = completeUploadSchema.parse(req.body);
    if (parsed.roomId !== req.auth!.roomId) {
      throw Errors.forbidden('Token does not match target room');
    }

    const { file, message } = await filesService.completeUpload({
      fileId: parsed.fileId,
      roomId: req.auth!.roomId,
      participantId: req.auth!.participantId,
    });

    const io = getIO();
    if (io) {
      io.to(`room:${req.auth!.roomId}`).emit('file:uploaded', file);
      io.to(`room:${req.auth!.roomId}`).emit('message:new', message);
    }

    res.json({ file, message });
  } catch (err) {
    next(err);
  }
});

// Request signed S3 download URL
filesRouter.get('/:fileId/download-url', requireRoomMember, async (req, res, next) => {
  try {
    const result = await filesService.getDownloadUrl(
      String(req.params.fileId),
      req.auth!.roomId
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Delete a file (uploader or host)
filesRouter.delete('/:fileId', requireRoomMember, async (req, res, next) => {
  try {
    const fileId = String(req.params.fileId);
    await filesService.deleteFile({
      fileId,
      roomId: req.auth!.roomId,
      actorId: req.auth!.participantId,
      actorRole: req.auth!.role,
    });

    getIO()?.to(`room:${req.auth!.roomId}`).emit('file:deleted', {
      fileId,
      roomId: req.auth!.roomId,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
