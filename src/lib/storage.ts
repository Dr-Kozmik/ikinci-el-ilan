import 'server-only';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { z } from 'zod';
import { AppError, assert } from '@/lib/errors';

const storageConfigSchema = z.object({
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3).max(63),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('false'),
}).refine(({ S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY }) =>
  Boolean(S3_ACCESS_KEY_ID) === Boolean(S3_SECRET_ACCESS_KEY),
);

let configuredStorage: { client: S3Client; bucket: string } | undefined;

function storageError() {
  return new AppError('STORAGE_UNAVAILABLE', 'Fotoğraf depolama hizmetine şu anda erişilemiyor.', 503);
}

function fileStorageError() {
  return new AppError('STORAGE_UNAVAILABLE', 'Dosya depolama hizmetine şu anda erişilemiyor.', 503);
}

function storage(onUnavailable: () => AppError = storageError) {
  if (configuredStorage) return configuredStorage;
  const config = storageConfigSchema.safeParse(process.env);
  if (!config.success) throw onUnavailable();

  const {
    S3_REGION: region, S3_ENDPOINT: endpoint, S3_BUCKET: bucket,
    S3_FORCE_PATH_STYLE, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey,
  } = config.data;
  configuredStorage = {
    bucket,
    client: new S3Client({
      region,
      endpoint,
      forcePathStyle: S3_FORCE_PATH_STYLE === 'true',
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    }),
  };
  return configuredStorage;
}

export async function storeListingImage(key: string, bytes: Uint8Array, mimeType: string): Promise<void> {
  const { client, bucket } = storage();
  try {
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentType: mimeType,
      ContentLength: bytes.byteLength,
    }), { abortSignal: AbortSignal.timeout(15_000) });
  } catch {
    throw storageError();
  }
}

export async function readStoredListingImage(
  key: string,
  expected: { mimeType: string; sizeBytes: number },
): Promise<{ body: ReadableStream<Uint8Array>; mimeType: string; sizeBytes: number }> {
  const { client, bucket } = storage();
  try {
    const { Body, ContentLength, ContentType } = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(15_000) },
    );
    assert(Body, 'IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
    const body = Body.transformToWebStream();
    if (ContentLength !== expected.sizeBytes || ContentType !== expected.mimeType) {
      await body.cancel();
      throw storageError();
    }
    return { body, ...expected };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof S3ServiceException && error.name === 'NoSuchKey') {
      throw new AppError('IMAGE_NOT_FOUND', 'Fotoğraf bulunamadı.', 404);
    }
    throw storageError();
  }
}

export async function discardStoredListingImage(key: string): Promise<void> {
  try {
    const { client, bucket } = storage();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(15_000),
    });
  } catch {
    console.error(JSON.stringify({ level: 'error', event: 'listing_image_storage_cleanup_failed' }));
  }
}

export async function storeListingFile(key: string, bytes: Uint8Array, mimeType: string): Promise<void> {
  const { client, bucket } = storage(fileStorageError);
  try {
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentType: mimeType,
      ContentLength: bytes.byteLength,
    }), { abortSignal: AbortSignal.timeout(30_000) });
  } catch {
    throw fileStorageError();
  }
}

export async function readStoredListingFile(
  key: string,
  expected: { mimeType: string; sizeBytes: number },
): Promise<{ body: ReadableStream<Uint8Array>; mimeType: string; sizeBytes: number }> {
  const { client, bucket } = storage(fileStorageError);
  try {
    const { Body, ContentLength, ContentType } = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(30_000) },
    );
    assert(Body, 'FILE_NOT_FOUND', 'Dosya bulunamadı.', 404);
    const body = Body.transformToWebStream();
    if (ContentLength !== expected.sizeBytes || ContentType !== expected.mimeType) {
      await body.cancel();
      throw fileStorageError();
    }
    return { body, ...expected };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof S3ServiceException && error.name === 'NoSuchKey') {
      throw new AppError('FILE_NOT_FOUND', 'Dosya bulunamadı.', 404);
    }
    throw fileStorageError();
  }
}

export async function discardStoredListingFile(key: string): Promise<void> {
  try {
    const { client, bucket } = storage(fileStorageError);
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(15_000),
    });
  } catch {
    console.error(JSON.stringify({ level: 'error', event: 'listing_file_storage_cleanup_failed' }));
  }
}
