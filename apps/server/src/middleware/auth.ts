import { NextFunction, Request, Response } from 'express';
import { ParticipantRole } from '@connectroom/shared-types';
import { query } from '../database/pool';
import { isTokenRevoked } from '../services/redis';
import { Errors } from '../utils/errors';
import { SessionTokenPayload, verifySessionToken } from '../modules/auth/token.service';

export interface AuthenticatedContext {
  jti: string;
  participantId: string;
  roomId: string;
  role: ParticipantRole;
  displayName: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
      pendingAuth?: SessionTokenPayload;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

/**
 * Verifies that the caller has an active participant/host session for a room
 * and that the room is currently ACTIVE (rejects CLOSING/CLOSED immediately).
 */
export async function requireRoomMember(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(Errors.unauthorized('Missing authorization token'));
    }

    let payload: SessionTokenPayload;
    try {
      payload = verifySessionToken(token);
    } catch {
      return next(Errors.unauthorized('Invalid or expired session token'));
    }

    if (payload.role !== 'HOST' && payload.role !== 'PARTICIPANT') {
      return next(Errors.forbidden('Approval required before entering room'));
    }

    const revoked = await isTokenRevoked(payload.jti, payload.roomId);
    if (revoked) {
      return next(Errors.unauthorized('Session has been revoked'));
    }

    const roomParamId =
      typeof req.params.id === 'string'
        ? req.params.id
        : typeof req.params.roomId === 'string'
          ? req.params.roomId
          : undefined;
    if (roomParamId && roomParamId !== payload.roomId) {
      return next(Errors.forbidden('Token does not match target room'));
    }

    const result = await query<{
      room_status: string;
      expires_at: Date | null;
      participant_status: string;
      participant_role: ParticipantRole;
      display_name: string;
    }>(
      `SELECT r.status AS room_status, r.expires_at,
              p.status AS participant_status, p.role AS participant_role, p.display_name
       FROM rooms r
       JOIN participants p ON p.room_id = r.id
       WHERE r.id = $1 AND p.id = $2`,
      [payload.roomId, payload.sub]
    );

    const row = result.rows[0];
    if (!row) {
      return next(Errors.unauthorized('Room or participant session no longer exists'));
    }

    if (row.room_status !== 'ACTIVE') {
      return next(Errors.roomClosed('This room is closing or has closed'));
    }

    if (row.expires_at && row.expires_at.getTime() < Date.now()) {
      return next(Errors.roomClosed('This room has expired'));
    }

    if (row.participant_status !== 'ACTIVE') {
      return next(Errors.forbidden('You are no longer an active participant in this room'));
    }

    req.auth = {
      jti: payload.jti,
      participantId: payload.sub,
      roomId: payload.roomId,
      role: row.participant_role,
      displayName: row.display_name,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireHost(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    return next(Errors.unauthorized());
  }
  if (req.auth.role !== 'HOST') {
    return next(Errors.forbidden('Only the room host can perform this action'));
  }
  next();
}

export async function requirePendingRequestAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(Errors.unauthorized('Missing pending token'));
    }
    const payload = verifySessionToken(token);
    if (payload.role !== 'PENDING') {
      return next(Errors.forbidden('Invalid pending request token'));
    }
    req.pendingAuth = payload;
    next();
  } catch {
    next(Errors.unauthorized('Invalid or expired pending token'));
  }
}
