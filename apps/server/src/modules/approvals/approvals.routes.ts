import { Router } from 'express';
import { joinRequestSchema } from '@connectroom/validation';
import {
  requireHost,
  requirePendingRequestAuth,
  requireRoomMember,
} from '../../middleware/auth';
import { roomLookupRateLimiter } from '../../middleware/rateLimit';
import { getIO } from '../../sockets/io';
import * as approvalsService from './approvals.service';

export const approvalsRouter = Router();

// Submit a join request using room code & display name
approvalsRouter.post('/join-request', roomLookupRateLimiter, async (req, res, next) => {
  try {
    const parsed = joinRequestSchema.parse(req.body);
    const { response, requestDto } = await approvalsService.createJoinRequest(
      parsed.code,
      parsed.displayName
    );

    // Notify host(s) in real time
    getIO()?.to(`room:${response.roomId}:host`).emit('join:requested', requestDto);

    res.status(201).json(response);
  } catch (err) {
    next(err);
  }
});

// Check pending join request status (polling fallback)
approvalsRouter.get(
  '/join-request/:requestId/status',
  requirePendingRequestAuth,
  async (req, res, next) => {
    try {
      const { roomId, sub } = req.pendingAuth!;
      if (sub !== req.params.requestId) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden' } });
        return;
      }
      const result = await approvalsService.getJoinRequestStatus(roomId, sub);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// Cancel own pending join request
approvalsRouter.post(
  '/join-request/:requestId/cancel',
  requirePendingRequestAuth,
  async (req, res, next) => {
    try {
      const { roomId, sub } = req.pendingAuth!;
      if (sub !== req.params.requestId) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Cannot cancel another request' } });
        return;
      }
      await approvalsService.cancelJoinRequest(roomId, sub);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// List pending join requests (host only)
approvalsRouter.get('/:id/requests', requireRoomMember, requireHost, async (req, res, next) => {
  try {
    const requests = await approvalsService.listPendingRequests(req.auth!.roomId);
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

// Approve a join request (host only)
approvalsRouter.post(
  '/:id/approve/:requestId',
  requireRoomMember,
  requireHost,
  async (req, res, next) => {
    try {
      const roomId = req.auth!.roomId;
      const requestId = String(req.params.requestId);
      const session = await approvalsService.approveJoinRequest(roomId, requestId);

      const io = getIO();
      if (io) {
        // Deliver credentials to the waiting requester's socket room
        io.to(`pending:${requestId}`).emit('join:approved', session);
        // Notify existing room members
        io.to(`room:${roomId}`).emit('participant:joined', session.participant);
      }

      res.json({ approved: true, participant: session.participant });
    } catch (err) {
      next(err);
    }
  }
);

// Reject a join request (host only)
approvalsRouter.post(
  '/:id/reject/:requestId',
  requireRoomMember,
  requireHost,
  async (req, res, next) => {
    try {
      const roomId = req.auth!.roomId;
      const requestId = String(req.params.requestId);
      const rejected = await approvalsService.rejectJoinRequest(roomId, requestId);

      getIO()?.to(`pending:${requestId}`).emit('join:rejected', {
        requestId,
        roomId,
        reason: 'Your request to join was declined by the host.',
      });

      res.json({ rejected: true, request: rejected });
    } catch (err) {
      next(err);
    }
  }
);
