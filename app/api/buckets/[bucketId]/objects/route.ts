import { BucketStatus, ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { assertUploadRateLimit } from "@/lib/auth/rate-limit";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";
import { createStorageKey, removeStoredObject, writeStoredObject } from "@/lib/storage";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { assertPolicyOrThrow, assertUploadedPayloadSafe } from "@/lib/security/upload-guard";
import { getSystemPolicy } from "@/lib/system-policy";
import { dispatchWebhook } from "@/lib/webhooks";
import { snapshotCurrentVersion } from "@/lib/versions";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketId: string }> };

function decodeUploadHeader(value: string | null) {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    throw new AppError("上传文件头信息无效", 400, "INVALID_UPLOAD_HEADER");
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  let storageKey: string | null = null;

  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const policy = await getSystemPolicy();
    const { bucketId } = await params;
    const bucket = await requireAccessibleBucket(bucketId, user);

    if (bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("归档的存储桶不能上传对象", 409, "BUCKET_ARCHIVED");
    }

    const { assertUploadRateLimit } = await import("@/lib/auth/rate-limit");
    await assertUploadRateLimit({
      userId: user.id,
      ipAddress: context.ipAddress || "unknown",
      userLimitPerMinute: policy.uploadRateLimitPerUserPerMinute,
      ipLimitPerMinute: policy.uploadRateLimitPerIpPerMinute,
    });

    const rawKey = decodeUploadHeader(request.headers.get("x-object-key"));
    if (!rawKey) throw new AppError("缺少对象路径", 400, "OBJECT_KEY_REQUIRED");

    const objectKey = normalizeObjectKey(rawKey);
    const existing = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });
    const allowOverwrite =
      bucket.versioningEnabled || request.headers.get("x-allow-overwrite") === "1";
    if (existing?.status === ObjectStatus.ACTIVE && !allowOverwrite) {
      throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");
    }

    const contentLengthValue = request.headers.get("content-length");
    const contentLength = contentLengthValue ? Number(contentLengthValue) : null;
    if (contentLength !== null && (!Number.isSafeInteger(contentLength) || contentLength < 0)) {
      throw new AppError("Content-Length 无效", 400, "INVALID_CONTENT_LENGTH");
    }

    const originalName =
      decodeUploadHeader(request.headers.get("x-file-name"))?.slice(0, 255) ||
      objectNameFromKey(objectKey);
    const mimeType = (request.headers.get("content-type") || "application/octet-stream").slice(0, 191);

    assertPolicyOrThrow(policy, {
      fileName: originalName,
      objectKey,
      mimeType,
      sizeBytes: contentLength,
    });

    const activeObjectCount = await db.storageObject.count({
      where: { bucketId: bucket.id, status: ObjectStatus.ACTIVE },
    });
    if (!existing && activeObjectCount >= policy.maxObjectsPerBucket) {
      throw new AppError("该存储桶对象数量已达系统上限", 413, "BUCKET_OBJECT_LIMIT");
    }

    const usage = await db.storageObject.aggregate({
      where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: bucket.ownerId } },
      _sum: { sizeBytes: true },
    });
    const usedBytes = usage._sum.sizeBytes ?? BigInt(0);
    const replaceCredit =
      existing?.status === ObjectStatus.ACTIVE && !bucket.versioningEnabled
        ? existing.sizeBytes
        : BigInt(0);
    const remainingBytes = bucket.owner.storageQuotaBytes - usedBytes + replaceCredit;
    if (remainingBytes <= BigInt(0)) {
      throw new AppError("账号存储配额已用完", 413, "STORAGE_QUOTA_EXCEEDED");
    }
    if (contentLength !== null && BigInt(contentLength) > remainingBytes) {
      throw new AppError("文件大小超过账号剩余配额", 413, "STORAGE_QUOTA_EXCEEDED");
    }

    const streamLimit = Math.min(policy.maxUploadBytes, Number(remainingBytes));
    const uploadedStorageKey = createStorageKey(bucket.id);
    storageKey = uploadedStorageKey;
    const stored = await writeStoredObject(request.body, uploadedStorageKey, streamLimit);

    try {
      assertPolicyOrThrow(policy, {
        fileName: originalName,
        objectKey,
        mimeType,
        sizeBytes: stored.sizeBytes,
      });
      await assertUploadedPayloadSafe({
        policy,
        fileName: originalName,
        objectKey,
        mimeType,
        storageKey: uploadedStorageKey,
      });
    } catch (error) {
      await removeStoredObject(uploadedStorageKey).catch(() => undefined);
      throw error;
    }

    const committed = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${bucket.ownerId} FOR UPDATE`;

      const [owner, finalUsage, currentObject] = await Promise.all([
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
      const replaceCredit =
        currentObject?.status === ObjectStatus.ACTIVE && !bucket.versioningEnabled
          ? currentObject.sizeBytes
          : BigInt(0);
      if (
        (finalUsage._sum.sizeBytes ?? BigInt(0)) - replaceCredit + BigInt(stored.sizeBytes) >
        owner.storageQuotaBytes
      ) {
        throw new AppError("并发上传导致存储配额不足", 413, "STORAGE_QUOTA_EXCEEDED");
      }
      if (currentObject?.status === ObjectStatus.ACTIVE && bucket.versioningEnabled) {
        await snapshotCurrentVersion(tx, currentObject, user.id);
      } else if (currentObject?.status === ObjectStatus.ACTIVE && !allowOverwrite) {
        throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");
      }

      const object = currentObject
        ? await tx.storageObject.update({
            where: { id: currentObject.id },
            data: {
              uploadedById: user.id,
              originalName,
              storageKey: uploadedStorageKey,
              sizeBytes: BigInt(stored.sizeBytes),
              mimeType,
              checksumSha256: stored.checksumSha256,
              etag: stored.etag,
              status: ObjectStatus.ACTIVE,
              deletedAt: null,
              metadata: { uploadSource: "browser" },
            },
          })
        : await tx.storageObject.create({
            data: {
              bucketId: bucket.id,
              uploadedById: user.id,
              objectKey,
              originalName,
              storageKey: uploadedStorageKey,
              sizeBytes: BigInt(stored.sizeBytes),
              mimeType,
              checksumSha256: stored.checksumSha256,
              etag: stored.etag,
              metadata: { uploadSource: "browser" },
            },
          });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: currentObject ? "object.replace_deleted" : "object.upload",
          resourceType: "object",
          resourceId: object.id,
          summary: `上传对象 ${objectKey}`,
          metadata: { bucketId: bucket.id, objectKey, sizeBytes: stored.sizeBytes },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });

      return {
        object,
        previousStorageKey:
          currentObject?.status === ObjectStatus.ACTIVE && bucket.versioningEnabled
            ? null
            : currentObject?.storageKey ?? null,
      };
    });

    if (committed.previousStorageKey && committed.previousStorageKey !== uploadedStorageKey) {
      await removeStoredObject(committed.previousStorageKey);
    }

    dispatchWebhook(bucket.ownerId, "object.upload", {
      objectId: committed.object.id,
      bucketId: bucket.id,
      objectKey,
      sizeBytes: stored.sizeBytes,
    });

    return Response.json({ object: serializeObject(committed.object) }, { status: existing ? 200 : 201 });
  } catch (error) {
    if (storageKey) await removeStoredObject(storageKey).catch(() => undefined);
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
