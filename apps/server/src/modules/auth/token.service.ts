import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { ParticipantRole } from '@connectroom/shared-types';
import { env } from '../../config/env';

export interface SessionTokenPayload {
  jti: string;
  sub: string; // participantId or requestId
  roomId: string;
  role: ParticipantRole | 'PENDING';
  displayName: string;
}

export function signSessionToken(
  payload: Omit<SessionTokenPayload, 'jti'>,
  expiresInSeconds = 60 * 60 * 24
): { token: string; jti: string; expiresAt: string } {
  const jti = crypto.randomUUID();
  const fullPayload: SessionTokenPayload = { ...payload, jti };
  const token = jwt.sign(fullPayload, env.JWT_SECRET, {
    expiresIn: expiresInSeconds,
    issuer: 'connectroom',
    audience: 'connectroom-client',
  });
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  return { token, jti, expiresAt };
}

export function verifySessionToken(token: string): SessionTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    issuer: 'connectroom',
    audience: 'connectroom-client',
  });
  return decoded as SessionTokenPayload;
}
