import { beforeAll, describe, expect, it } from 'vitest';
import {
  isAllowedFile,
  roomCodeSchema,
  verifyFileMagicBytes,
} from '@connectroom/validation';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-chars-long';
  process.env.HOST_CREDENTIAL_SECRET = 'test-host-secret-key-at-least-32-chars';
  process.env.SESSION_SECRET = 'test-session-secret-at-least-32-chars-long';
});

describe('Room Code & Credential Security', () => {
  it('generates valid CR-XXXXXX room codes without collisions', async () => {
    const { generateRoomCode } = await import('../utils/crypto');
    const codes = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode();
      expect(roomCodeSchema.safeParse(code).success).toBe(true);
      codes.add(code);
    }
    expect(codes.size).toBe(200);
  });

  it('hashes and verifies host credentials with constant-time comparison', async () => {
    const { generateHostCredential, hashHostCredential, verifyHostCredential } =
      await import('../utils/crypto');
    const cred = generateHostCredential();
    const hash = hashHostCredential(cred);
    expect(hash).not.toBe(cred);
    expect(verifyHostCredential(cred, hash)).toBe(true);
    expect(verifyHostCredential('wrong-credential', hash)).toBe(false);
  });
});

describe('File Type & Magic Bytes Validation', () => {
  it('accepts valid extensions and matching MIME types', () => {
    expect(isAllowedFile('photo.png', 'image/png')).toBe(true);
    expect(isAllowedFile('report.pdf', 'application/pdf')).toBe(true);
    expect(isAllowedFile('malware.exe', 'application/x-msdownload')).toBe(false);
    expect(isAllowedFile('script.png', 'application/javascript')).toBe(false);
  });

  it('verifies file magic bytes against extension', () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(verifyFileMagicBytes(pngHeader, 'png')).toBe(true);
    expect(verifyFileMagicBytes(pngHeader, 'pdf')).toBe(false);

    const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]);
    expect(verifyFileMagicBytes(pdfHeader, 'pdf')).toBe(true);

    const binaryAsTxt = new Uint8Array([0x4d, 0x5a, 0x00, 0x00]);
    expect(verifyFileMagicBytes(binaryAsTxt, 'txt')).toBe(false);
  });
});
