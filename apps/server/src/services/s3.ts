import {
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env';
import { logger } from '../config/logger';

export const s3Client = new S3Client({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT || undefined,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
  credentials:
    env.S3_ACCESS_KEY && env.S3_SECRET_KEY
      ? {
          accessKeyId: env.S3_ACCESS_KEY,
          secretAccessKey: env.S3_SECRET_KEY,
        }
      : undefined,
});

export function isS3Configured(): boolean {
  return Boolean(env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY);
}

export async function ensureBucketExists(): Promise<void> {
  if (!isS3Configured()) return;
  try {
    await s3Client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
  } catch {
    try {
      await s3Client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
      logger.info({ bucket: env.S3_BUCKET }, 'Created S3 bucket');
    } catch (err) {
      logger.warn({ err, bucket: env.S3_BUCKET }, 'Could not auto-create S3 bucket');
    }
  }
}

export async function createSignedUploadUrl(
  storageKey: string,
  mimeType: string,
  expiresInSeconds = 300
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: storageKey,
    ContentType: mimeType,
  });
  return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
}

export async function createSignedDownloadUrl(
  storageKey: string,
  originalName: string,
  expiresInSeconds = 300
): Promise<string> {
  const safeName = originalName.replace(/["\r\n]/g, '_');
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: storageKey,
    ResponseContentDisposition: `attachment; filename="${safeName}"`,
  });
  return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
}

export async function headS3Object(
  storageKey: string
): Promise<{ contentLength: number; contentType?: string } | null> {
  try {
    const res = await s3Client.send(
      new HeadObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
      })
    );
    return {
      contentLength: res.ContentLength ?? 0,
      contentType: res.ContentType,
    };
  } catch {
    return null;
  }
}

export async function readObjectHeaderBytes(
  storageKey: string,
  byteCount = 512
): Promise<Uint8Array | null> {
  try {
    const res = await s3Client.send(
      new GetObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
        Range: `bytes=0-${byteCount - 1}`,
      })
    );
    if (!res.Body) return null;
    const chunks: Uint8Array[] = [];
    for await (const chunk of res.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch (err) {
    logger.warn({ err, storageKey }, 'Failed to read object header bytes');
    return null;
  }
}

export async function deleteS3Object(storageKey: string): Promise<void> {
  await s3Client.send(
    new DeleteObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey,
    })
  );
}

export async function deleteS3Objects(storageKeys: string[]): Promise<void> {
  if (storageKeys.length === 0) return;
  if (!isS3Configured()) {
    logger.warn({ count: storageKeys.length }, 'S3 not configured; skipping object deletion');
    return;
  }

  // S3 DeleteObjects supports up to 1000 keys per call
  for (let i = 0; i < storageKeys.length; i += 1000) {
    const batch = storageKeys.slice(i, i + 1000);
    await s3Client.send(
      new DeleteObjectsCommand({
        Bucket: env.S3_BUCKET,
        Delete: {
          Objects: batch.map((Key) => ({ Key })),
          Quiet: true,
        },
      })
    );
  }
}
