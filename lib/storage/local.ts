import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, open, readFile, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import { env } from "@/lib/env";
import { AppError } from "@/lib/http/errors";

// Keep storage resolution scoped so bundlers don't trace the whole project root.
const cwd = path.resolve(/* turbopackIgnore: true */ process.cwd());
const storageRoot = path.resolve(/* turbopackIgnore: true */ cwd, env.storageRoot);
const objectRoot = path.join(/* turbopackIgnore: true */ storageRoot, "objects");
const temporaryRoot = path.join(/* turbopackIgnore: true */ storageRoot, "tmp");

function assertInside(root: string, candidate: string) {
  const relative = path.relative(root, candidate);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Resolved storage path escaped its root.");
  }
}

export function createStorageKey(bucketId: string) {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return path.posix.join(bucketId, String(now.getUTCFullYear()), month, randomUUID());
}

export function resolveObjectPath(storageKey: string) {
  const candidate = path.resolve(objectRoot, ...storageKey.split("/"));
  assertInside(objectRoot, candidate);
  return candidate;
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

export async function writeStoredObject(
  body: ReadableStream<Uint8Array> | null,
  storageKey: string,
  maxBytes: number,
) {
  if (!body) throw new AppError("上传内容为空", 400, "EMPTY_UPLOAD");

  await Promise.all([mkdir(objectRoot, { recursive: true }), mkdir(temporaryRoot, { recursive: true })]);

  const temporaryPath = path.join(temporaryRoot, `${randomUUID()}.part`);
  const finalPath = resolveObjectPath(storageKey);
  assertInside(temporaryRoot, temporaryPath);
  await mkdir(path.dirname(finalPath), { recursive: true });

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
      callback(null, chunk);
    },
  });

  try {
    await pipeline(
      Readable.from(webStreamChunks(body)),
      meter,
      createWriteStream(temporaryPath, { flags: "wx" }),
    );
    await rename(temporaryPath, finalPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }

  const checksumSha256 = checksum.digest("hex");
  return { sizeBytes, checksumSha256, etag: `sha256-${checksumSha256}` };
}

export async function removeStoredObject(storageKey: string) {
  await unlink(resolveObjectPath(storageKey)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

export async function copyStoredObject(sourceStorageKey: string, destStorageKey: string) {
  const sourcePath = resolveObjectPath(sourceStorageKey);
  const destPath = resolveObjectPath(destStorageKey);
  await mkdir(path.dirname(destPath), { recursive: true });
  await copyFile(sourcePath, destPath);
}

export async function writeStoredBuffer(buffer: Buffer, storageKey: string, maxBytes: number) {
  if (buffer.byteLength > maxBytes) {
    throw new AppError("文件超过允许的上传大小", 413, "UPLOAD_TOO_LARGE");
  }
  const stream = Readable.toWeb(Readable.from(buffer)) as unknown as ReadableStream<Uint8Array>;
  return writeStoredObject(stream, storageKey, maxBytes);
}

export type StoredObjectRead = {
  stream: Readable;
  totalSize: number;
  start: number;
  end: number;
  partial: boolean;
};

export async function readStoredBuffer(storageKey: string) {
  try {
    return await readFile(resolveObjectPath(storageKey));
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    throw error;
  }
}

/** Read only the first N bytes for magic-byte / malware heuristics. */
export async function readStoredHead(storageKey: string, maxBytes = 64 * 1024) {
  const filePath = resolveObjectPath(storageKey);
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(filePath, "r");
    const buffer = Buffer.alloc(Math.max(1, maxBytes));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    throw error;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

export function multipartPartStorageKey(uploadId: string, partNumber: number) {
  return path.posix.join("multipart", uploadId, String(partNumber));
}

export async function concatenateStoredObjects(
  partStorageKeys: string[],
  destStorageKey: string,
  maxBytes: number,
) {
  await Promise.all([mkdir(objectRoot, { recursive: true }), mkdir(temporaryRoot, { recursive: true })]);

  const temporaryPath = path.join(temporaryRoot, `${randomUUID()}.part`);
  const finalPath = resolveObjectPath(destStorageKey);
  await mkdir(path.dirname(finalPath), { recursive: true });

  let sizeBytes = 0;
  const checksum = createHash("sha256");
  const output = createWriteStream(temporaryPath, { flags: "wx" });

  try {
    for (const partKey of partStorageKeys) {
      const partPath = resolveObjectPath(partKey);
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          sizeBytes += chunk.length;
          if (sizeBytes > maxBytes) {
            callback(new AppError("文件超过允许的上传大小", 413, "UPLOAD_TOO_LARGE"));
            return;
          }
          checksum.update(chunk);
          callback(null, chunk);
        },
      });
      await pipeline(createReadStream(partPath), meter, output, { end: false });
    }

    await new Promise<void>((resolve, reject) => {
      output.on("finish", () => resolve());
      output.on("error", reject);
      output.end();
    });

    await rename(temporaryPath, finalPath);
  } catch (error) {
    output.destroy();
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }

  const checksumSha256 = checksum.digest("hex");
  return { sizeBytes, checksumSha256, etag: `sha256-${checksumSha256}` };
}

export async function readStoredObject(storageKey: string, rangeHeader?: string | null): Promise<StoredObjectRead> {
  const filePath = resolveObjectPath(storageKey);
  const fileStat = await stat(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      throw new AppError("对象文件不存在", 404, "OBJECT_FILE_NOT_FOUND");
    }
    throw error;
  });
  const totalSize = fileStat.size;

  if (!rangeHeader) {
    return {
      stream: createReadStream(filePath),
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
  return {
    stream: createReadStream(filePath, { start, end }),
    totalSize,
    start,
    end,
    partial: true,
  };
}
