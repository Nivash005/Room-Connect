import crypto from 'crypto';
import { env } from '../config/env';

// Unambiguous uppercase alphanumeric characters (excludes 0, 1, I, O)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a cryptographically secure room code in the format CR-XXXXXX.
 */
export function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    const idx = bytes[i]! % CODE_ALPHABET.length;
    suffix += CODE_ALPHABET[idx];
  }
  return `CR-${suffix}`;
}

/**
 * Generates a cryptographically secure random credential string.
 */
export function generateHostCredential(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Hashes a host credential using HMAC-SHA256 with the server secret.
 */
export function hashHostCredential(credential: string): string {
  return crypto
    .createHmac('sha256', env.HOST_CREDENTIAL_SECRET)
    .update(credential)
    .digest('hex');
}

/**
 * Constant-time verification of a host credential against its stored hash.
 */
export function verifyHostCredential(credential: string, storedHash: string): boolean {
  const computed = hashHostCredential(credential);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
