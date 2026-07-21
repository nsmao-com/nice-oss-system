import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import { AppError } from "@/lib/http/errors";
import type { StorageBackendConfig } from "@/lib/storage/backend-config";
import type { StoredObjectRead } from "@/lib/storage/local";

function objectKey(storageKey: string) {
  return storageKey
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean)
    .join("/");
}

export function createS3Client(config: StorageBackendConfig) {
  if (config.provider !== "s3") {
    throw new AppError("当前不是 S3 存储后端", 500, "STORAGE_NOT_S3");
  }
  return new S3Client({
    region: config.s3.region || "auto",
    endpoint: config.s3.endpoint || undefined,
    forcePathStyle: config.s3.forcePathStyle,
    credentials: {
      accessKeyId: config.s3.accessKeyId,
      secretAccessKey: config.s3.secretAccessKey,
    },
  });
}

async function* webStreamChunks(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield Buffer.from(value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function collectLimited(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<{ buffer: Buffer; checksumSha256: string; sizeBytes: number }> {
  const chunks: Buffer[] = [];
  let sizeBytes = 0;
  const checksum = createHash("sha256");
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      sizeBytes += chunk.length;
      if (sizeBytes > maxBytes) {
        callback(new AppError("文件超过允许的上传大小", 413, "UPLOAD_TOO_LARGE"));
        return;
      }
      checksum.update(chunk);
      chunks.push(chunk);
      callback(null, chunk);
    },
  });

  await pipeline(Readable.from(webStreamChunks(body)), meter);
  return {
    buffer: Buffer.concat(chunks),
    checksumSha256: checksum.digest("hex"),
    sizeBytes,
  };
}

export async function writeStoredObjectS3(
  config: StorageBackendConfig,
  body: ReadableStream<Uint8Array> | null,
  storageKey: string,
  maxBytes: number,
) {
  if (!body) throw new AppError("上传内容为空", 400, "EMPTY_UPLOAD");
  const client = createS3Client(config);
  const collected = await collectLimited(body, maxBytes);
  await client.send(
    new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: objectKey(storageKey),
      Body: collected.buffer,
      ContentLength: collected.sizeBytes,
    }),
  );
  return {
    sizeBytes: collected.sizeBytes,
    checksumSha256: collected.checksumSha256,
    etag: `sha256-${collected.checksumSha256}`,
  };
}

export async function writeStoredBufferS3(
  config: StorageBackendConfig,
  buffer: Buffer,
  storageKey: string,
  maxBytes: number,
) {
  if (buffer.byteLength > maxBytes) {
    throw new AppError("文件超过允许的上传大小", 413, "UPLOAD_TOO_LARGE");
  }
  const stream = Readable.toWeb(Readable.from(buffer)) as unknown as ReadableStream<Uint8Array>;
  return writeStoredObjectS3(config, stream, storageKey, maxBytes);
}

export async function removeStoredObjectS3(config: StorageBackendConfig, storageKey: string) {
  const client = createS3Client(config);
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.s3.bucket,
      Key: objectKey(storageKey),
    }),
  );
}

export async function copyStoredObjectS3(
  config: StorageBackendConfig,
  sourceStorageKey: string,
  destStorageKey: string,
) {
  const client = createS3Client(config);
  await client.send(
    new CopyObjectCommand({
      Bucket: config.s3.bucket,
      Key: objectKey(destStorageKey),
      CopySource: `${config.s3.bucket}/${objectKey(sourceStorageKey)}`,
    }),
  );
}

export async function readStoredBufferS3(config: StorageBackendConfig, storageKey: string) {
  const client = createS3Client(config);
  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: config.s3.bucket,
        Key: objectKey(storageKey),
      }),
    );
    if (!result.Body) {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    const bytes = await result.Body.transformToByteArray();
    return Buffer.from(bytes);
  } catch (error) {
    if (error instanceof AppError) throw error;
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    if (name === "NoSuchKey" || name === "NotFound") {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    throw error;
  }
}

export async function readStoredHeadS3(
  config: StorageBackendConfig,
  storageKey: string,
  maxBytes = 64 * 1024,
) {
  const client = createS3Client(config);
  try {
    const end = Math.max(0, maxBytes - 1);
    const result = await client.send(
      new GetObjectCommand({
        Bucket: config.s3.bucket,
        Key: objectKey(storageKey),
        Range: `bytes=0-${end}`,
      }),
    );
    if (!result.Body) {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    const bytes = await result.Body.transformToByteArray();
    return Buffer.from(bytes);
  } catch (error) {
    if (error instanceof AppError) throw error;
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    if (name === "NoSuchKey" || name === "NotFound") {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    throw error;
  }
}

export async function concatenateStoredObjectsS3(
  config: StorageBackendConfig,
  partStorageKeys: string[],
  destStorageKey: string,
  maxBytes: number,
) {
  const parts: Buffer[] = [];
  let sizeBytes = 0;
  const checksum = createHash("sha256");

  for (const partKey of partStorageKeys) {
    const part = await readStoredBufferS3(config, partKey);
    sizeBytes += part.byteLength;
    if (sizeBytes > maxBytes) {
      throw new AppError("文件超过允许的上传大小", 413, "UPLOAD_TOO_LARGE");
    }
    checksum.update(part);
    parts.push(part);
  }

  const buffer = Buffer.concat(parts);
  await writeStoredBufferS3(config, buffer, destStorageKey, maxBytes);
  const checksumSha256 = checksum.digest("hex");
  return { sizeBytes, checksumSha256, etag: `sha256-${checksumSha256}` };
}

export async function readStoredObjectS3(
  config: StorageBackendConfig,
  storageKey: string,
  rangeHeader?: string | null,
): Promise<StoredObjectRead> {
  const client = createS3Client(config);
  const key = objectKey(storageKey);

  let totalSize = 0;
  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
      }),
    );
    totalSize = Number(head.ContentLength ?? 0);
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    if (name === "NotFound" || name === "NoSuchKey") {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    throw error;
  }

  if (!rangeHeader) {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
      }),
    );
    if (!result.Body) {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    const nodeStream = result.Body as unknown as Readable;
    return {
      stream: nodeStream,
      totalSize,
      start: 0,
      end: Math.max(totalSize - 1, 0),
      partial: false,
    };
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match || (!match[1] && !match[2])) {
    throw new AppError("Range 请求无效", 416, "INVALID_RANGE");
  }

  let start: number;
  let end: number;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    start = Math.max(totalSize - suffixLength, 0);
    end = totalSize - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : totalSize - 1;
  }

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= totalSize) {
    throw new AppError("Range 超出对象范围", 416, "INVALID_RANGE");
  }

  end = Math.min(end, totalSize - 1);
  const result = await client.send(
    new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: key,
      Range: `bytes=${start}-${end}`,
    }),
  );
  if (!result.Body) {
    throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
  }

  return {
    stream: result.Body as unknown as Readable,
    totalSize,
    start,
    end,
    partial: true,
  };
}
