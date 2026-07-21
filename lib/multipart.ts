import { BucketStatus, MultipartUploadStatus, ObjectStatus } from "@/generated/prisma/enums";
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/http/errors";
import { requireAccessibleBucket } from "@/lib/permissions";
import { randomToken } from "@/lib/security/crypto";
import {
  concatenateStoredObjects,
  createStorageKey,
  multipartPartStorageKey,
  removeStoredObject,
  writeStoredObject,
} from "@/lib/storage";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { assertPolicyOrThrow, assertUploadedPayloadSafe } from "@/lib/security/upload-guard";
import { getSystemPolicy } from "@/lib/system-policy";
import { dispatchWebhook } from "@/lib/webhooks";
import { snapshotCurrentVersion } from "@/lib/versions";

const MULTIPART_TTL_MS = 24 * 60 * 60 * 1000;

export async function initMultipartUpload(
  bucketId: string,
  user: User,
  input: {
    objectKey: string;
    fileName: string;
    mimeType: string;
    partSize?: number | null;
  },
) {
  const policy = await getSystemPolicy();
  const bucket = await requireAccessibleBucket(bucketId, user);

  if (bucket.status !== BucketStatus.ACTIVE) {
    throw new AppError("归档的存储桶不能上传对象", 409, "BUCKET_ARCHIVED");
  }

  const objectKey = normalizeObjectKey(input.objectKey);
  const partSizeBytes = input.partSize ?? policy.multipartPartSizeBytes;
  if (!Number.isSafeInteger(partSizeBytes) || partSizeBytes < 1024 * 1024) {
    throw new AppError("分片大小无效", 400, "INVALID_PART_SIZE");
  }

  const originalName = input.fileName.slice(0, 255) || objectNameFromKey(objectKey);
  const mimeType = input.mimeType.slice(0, 191) || "application/octet-stream";
  assertPolicyOrThrow(policy, {
    fileName: originalName,
    objectKey,
    mimeType,
  });

  const uploadToken = randomToken(24);
  const upload = await db.multipartUpload.create({
    data: {
      uploadToken,
      bucketId: bucket.id,
      createdById: user.id,
      objectKey,
      originalName,
      mimeType,
      partSizeBytes,
      expiresAt: new Date(Date.now() + MULTIPART_TTL_MS),
    },
  });

  return { upload, partSizeBytes };
}

export async function requireInProgressMultipart(uploadToken: string, user: User) {
  const upload = await db.multipartUpload.findUnique({
    where: { uploadToken },
    include: { bucket: { include: { owner: true } }, parts: true },
  });

  if (!upload) throw new AppError("分片上传不存在", 404, "MULTIPART_NOT_FOUND");
  if (upload.status !== MultipartUploadStatus.IN_PROGRESS) {
    throw new AppError("分片上传已结束", 409, "MULTIPART_NOT_ACTIVE");
  }
  if (upload.expiresAt <= new Date()) {
    throw new AppError("分片上传已过期", 410, "MULTIPART_EXPIRED");
  }

  await requireAccessibleBucket(upload.bucketId, user);
  return upload;
}

export async function uploadMultipartPart(
  uploadToken: string,
  user: User,
  partNumber: number,
  body: ReadableStream<Uint8Array> | null,
) {
  if (!Number.isSafeInteger(partNumber) || partNumber < 1 || partNumber > 10_000) {
    throw new AppError("分片序号无效", 400, "INVALID_PART_NUMBER");
  }

  const upload = await requireInProgressMultipart(uploadToken, user);
  const policy = await getSystemPolicy();
  const storageKey = multipartPartStorageKey(upload.id, partNumber);
  const maxBytes = Math.max(policy.maxUploadBytes, upload.partSizeBytes * 2);

  const stored = await writeStoredObject(body, storageKey, maxBytes);

  await db.multipartPart.upsert({
    where: {
      uploadId_partNumber: { uploadId: upload.id, partNumber },
    },
    create: {
      uploadId: upload.id,
      partNumber,
      storageKey,
      sizeBytes: BigInt(stored.sizeBytes),
      etag: stored.etag,
      checksumSha256: stored.checksumSha256,
    },
    update: {
      storageKey,
      sizeBytes: BigInt(stored.sizeBytes),
      etag: stored.etag,
      checksumSha256: stored.checksumSha256,
    },
  });

  return { etag: stored.etag, partNumber, sizeBytes: stored.sizeBytes };
}

export async function completeMultipartUpload(
  uploadToken: string,
  user: User,
  context: { ipAddress: string | null; userAgent: string | null },
  options?: { allowOverwrite?: boolean },
) {
  const upload = await requireInProgressMultipart(uploadToken, user);
  const policy = await getSystemPolicy();
  const bucket = upload.bucket;

  const parts = await db.multipartPart.findMany({
    where: { uploadId: upload.id },
    orderBy: { partNumber: "asc" },
  });
  if (!parts.length) throw new AppError("尚未上传任何分片", 400, "MULTIPART_EMPTY");

  for (let index = 0; index < parts.length; index += 1) {
    if (parts[index].partNumber !== index + 1) {
      throw new AppError("分片序号不连续", 400, "MULTIPART_GAP");
    }
  }

  const objectKey = upload.objectKey;
  const mimeType = upload.mimeType;
  const originalName = upload.originalName;

  assertPolicyOrThrow(policy, {
    fileName: originalName,
    objectKey,
    mimeType,
    sizeBytes: Number(
      parts.reduce((sum, part) => sum + part.sizeBytes, BigInt(0)),
    ),
  });

  const finalStorageKey = createStorageKey(bucket.id);
  const stored = await concatenateStoredObjects(
    parts.map((part) => part.storageKey),
    finalStorageKey,
    policy.maxUploadBytes,
  );

  try {
    await assertUploadedPayloadSafe({
      policy,
      fileName: originalName,
      objectKey,
      mimeType,
      storageKey: finalStorageKey,
    });
  } catch (error) {
    await removeStoredObject(finalStorageKey).catch(() => undefined);
    throw error;
  }

  const committed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${bucket.ownerId} FOR UPDATE`;

    const [owner, usage, currentObject] = await Promise.all([
      tx.user.findUnique({ where: { id: bucket.ownerId } }),
      tx.storageObject.aggregate({
        where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: bucket.ownerId } },
        _sum: { sizeBytes: true },
      }),
      tx.storageObject.findUnique({
        where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
      }),
    ]);

    if (!owner) throw new AppError("存储桶所有者不存在", 409, "OWNER_NOT_FOUND");
    if ((usage._sum.sizeBytes ?? BigInt(0)) + BigInt(stored.sizeBytes) > owner.storageQuotaBytes) {
      throw new AppError("存储配额不足", 413, "STORAGE_QUOTA_EXCEEDED");
    }

    if (currentObject?.status === ObjectStatus.ACTIVE && bucket.versioningEnabled) {
      await snapshotCurrentVersion(tx, currentObject, user.id);
    } else if (currentObject?.status === ObjectStatus.ACTIVE && !options?.allowOverwrite) {
      throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");
    }

    const object = currentObject
      ? await tx.storageObject.update({
          where: { id: currentObject.id },
          data: {
            uploadedById: user.id,
            originalName,
            storageKey: finalStorageKey,
            sizeBytes: BigInt(stored.sizeBytes),
            mimeType,
            checksumSha256: stored.checksumSha256,
            etag: stored.etag,
            status: ObjectStatus.ACTIVE,
            deletedAt: null,
            metadata: { uploadSource: "multipart" },
          },
        })
      : await tx.storageObject.create({
          data: {
            bucketId: bucket.id,
            uploadedById: user.id,
            objectKey,
            originalName,
            storageKey: finalStorageKey,
            sizeBytes: BigInt(stored.sizeBytes),
            mimeType,
            checksumSha256: stored.checksumSha256,
            etag: stored.etag,
            metadata: { uploadSource: "multipart" },
          },
        });

    await tx.multipartUpload.update({
      where: { id: upload.id },
      data: { status: MultipartUploadStatus.COMPLETED },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "object.upload",
        resourceType: "object",
        resourceId: object.id,
        summary: `分片上传完成 ${objectKey}`,
        metadata: { bucketId: bucket.id, uploadToken, sizeBytes: stored.sizeBytes },
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

      return {
        object,
        previousStorageKey:
          currentObject?.status === ObjectStatus.ACTIVE && bucket.versioningEnabled
            ? null
            : currentObject?.storageKey && currentObject.storageKey !== finalStorageKey
              ? currentObject.storageKey
              : null,
      };
  });

  if (committed.previousStorageKey && committed.previousStorageKey !== finalStorageKey) {
    await removeStoredObject(committed.previousStorageKey);
  }

  await Promise.all(parts.map((part) => removeStoredObject(part.storageKey).catch(() => undefined)));

  dispatchWebhook(bucket.ownerId, "object.upload", {
    objectId: committed.object.id,
    bucketId: bucket.id,
    objectKey,
    sizeBytes: stored.sizeBytes,
  });

  return committed.object;
}

export async function abortMultipartUpload(uploadToken: string, user: User) {
  const upload = await requireInProgressMultipart(uploadToken, user);
  const parts = await db.multipartPart.findMany({ where: { uploadId: upload.id } });

  await db.multipartUpload.update({
    where: { id: upload.id },
    data: { status: MultipartUploadStatus.ABORTED },
  });

  await Promise.all(parts.map((part) => removeStoredObject(part.storageKey).catch(() => undefined)));
  return { aborted: true, uploadId: upload.id };
}
