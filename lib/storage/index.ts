import { getStorageBackend } from "@/lib/storage/backend-config";
import {
  concatenateStoredObjects as concatenateLocal,
  copyStoredObject as copyLocal,
  createStorageKey,
  multipartPartStorageKey,
  readStoredBuffer as readBufferLocal,
  readStoredHead as readHeadLocal,
  readStoredObject as readLocal,
  removeStoredObject as removeLocal,
  resolveObjectPath,
  writeStoredBuffer as writeBufferLocal,
  writeStoredObject as writeLocal,
  type StoredObjectRead,
} from "@/lib/storage/local";
import {
  concatenateStoredObjectsS3,
  copyStoredObjectS3,
  readStoredBufferS3,
  readStoredHeadS3,
  readStoredObjectS3,
  removeStoredObjectS3,
  writeStoredBufferS3,
  writeStoredObjectS3,
} from "@/lib/storage/s3";

export type { StoredObjectRead };
export { createStorageKey, multipartPartStorageKey, resolveObjectPath };

export async function writeStoredObject(
  body: ReadableStream<Uint8Array> | null,
  storageKey: string,
  maxBytes: number,
) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return writeStoredObjectS3(backend, body, storageKey, maxBytes);
  }
  return writeLocal(body, storageKey, maxBytes);
}

export async function writeStoredBuffer(buffer: Buffer, storageKey: string, maxBytes: number) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return writeStoredBufferS3(backend, buffer, storageKey, maxBytes);
  }
  return writeBufferLocal(buffer, storageKey, maxBytes);
}

export async function removeStoredObject(storageKey: string) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return removeStoredObjectS3(backend, storageKey);
  }
  return removeLocal(storageKey);
}

export async function copyStoredObject(sourceStorageKey: string, destStorageKey: string) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return copyStoredObjectS3(backend, sourceStorageKey, destStorageKey);
  }
  return copyLocal(sourceStorageKey, destStorageKey);
}

export async function concatenateStoredObjects(
  partStorageKeys: string[],
  destStorageKey: string,
  maxBytes: number,
) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return concatenateStoredObjectsS3(backend, partStorageKeys, destStorageKey, maxBytes);
  }
  return concatenateLocal(partStorageKeys, destStorageKey, maxBytes);
}

export async function readStoredObject(
  storageKey: string,
  rangeHeader?: string | null,
): Promise<StoredObjectRead> {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return readStoredObjectS3(backend, storageKey, rangeHeader);
  }
  return readLocal(storageKey, rangeHeader);
}

export async function readStoredBuffer(storageKey: string) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return readStoredBufferS3(backend, storageKey);
  }
  return readBufferLocal(storageKey);
}

export async function readStoredHead(storageKey: string, maxBytes = 64 * 1024) {
  const backend = await getStorageBackend();
  if (backend.provider === "s3") {
    return readStoredHeadS3(backend, storageKey, maxBytes);
  }
  return readHeadLocal(storageKey, maxBytes);
}
