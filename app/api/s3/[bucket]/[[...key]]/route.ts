import { BucketStatus, ObjectStatus, UserRole } from "@/generated/prisma/enums";
import type { User } from "@/generated/prisma/client";
import { requireApiUser } from "@/lib/auth/guards";
import { assertUploadRateLimit } from "@/lib/auth/rate-limit";
import { listBucketObjectKeys } from "@/lib/bucket-list";
import { db } from "@/lib/db";
import { createDownloadResponse } from "@/lib/http/download";
import { AppError, hasErrorCode } from "@/lib/http/errors";
import { getRequestContext } from "@/lib/http/request";
import { softDeleteObjectInTx } from "@/lib/objects/delete";
import { serializeObject } from "@/lib/serializers";
import { safeServedMimeType } from "@/lib/security/content-type";
import {
  createStorageKey,
  readStoredObject,
  removeStoredObject,
  writeStoredObject,
} from "@/lib/storage";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { assertPolicyOrThrow, assertUploadedPayloadSafe } from "@/lib/security/upload-guard";
import { getSystemPolicy } from "@/lib/system-policy";
import { dispatchWebhook } from "@/lib/webhooks";
import { snapshotCurrentVersion } from "@/lib/versions";
import type { ApiTokenScope } from "@/lib/api-tokens";
import { authenticateS3Request, type S3Auth } from "@/lib/s3/auth";
import {
  isS3Protocol,
  s3OptionsResponse,
  S3_CORS_HEADERS,
  toS3OrJsonErrorResponse,
} from "@/lib/s3/http";
import { listObjectsV2Xml, s3XmlResponse } from "@/lib/s3/xml";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucket: string; key?: string[] }> };

async function resolveBucket(slug: string, user: User) {
  const bucket = await db.bucket.findFirst({
    where: {
      slug,
      ...(user.role === UserRole.ADMIN ? {} : { ownerId: user.id }),
    },
    include: { owner: true },
  });
  if (!bucket) throw new AppError("存储桶不存在", 404, "BUCKET_NOT_FOUND");
  return bucket;
}

async function resolveRouteAuth(request: Request, scope: ApiTokenScope) {
  const s3 = isS3Protocol(request);
  if (s3) {
    const s3Auth = await authenticateS3Request(request, scope);
    return { s3: true as const, user: s3Auth.user, s3Auth };
  }
  const user = await requireApiUser(request, scope);
  return { s3: false as const, user, s3Auth: null as S3Auth | null };
}

function parseMaxKeys(url: URL) {
  const raw = url.searchParams.get("max-keys");
  if (!raw) return 1000;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return 1000;
  return Math.min(Math.floor(parsed), 1000);
}

export async function OPTIONS() {
  return s3OptionsResponse();
}

export async function GET(request: Request, { params }: RouteContext) {
  let s3 = false;
  try {
    const auth = await resolveRouteAuth(request, "read");
    s3 = auth.s3;
    const { bucket: bucketSlug, key } = await params;
    const bucket = await resolveBucket(bucketSlug, auth.user);

    if (!key?.length) {
      const url = new URL(request.url);
      const prefix = url.searchParams.get("prefix") ?? "";
      const delimiter = url.searchParams.get("delimiter") ?? "";
      const maxKeys = parseMaxKeys(url);
      const { objects, commonPrefixes } = await listBucketObjectKeys({
        bucketId: bucket.id,
        prefix,
        delimiter,
        take: maxKeys,
      });

      if (auth.s3) {
        const xml = listObjectsV2Xml({
          bucket: bucket.slug,
          prefix,
          delimiter,
          maxKeys,
          isTruncated: objects.length >= maxKeys,
          keyCount: objects.length,
          contents: objects.map((object) => ({
            key: object.objectKey,
            size: Number(object.sizeBytes),
            etag: object.etag,
            lastModified: object.updatedAt.toISOString(),
          })),
          commonPrefixes,
        });
        return s3XmlResponse(xml, 200, S3_CORS_HEADERS);
      }

      return Response.json({
        bucket: bucket.slug,
        prefix,
        delimiter,
        contents: objects.map((object) => ({
          key: object.objectKey,
          size: Number(object.sizeBytes),
          etag: object.etag,
          lastModified: object.updatedAt.toISOString(),
        })),
        commonPrefixes: commonPrefixes.map((item) => ({ prefix: item })),
      });
    }

    const objectKey = normalizeObjectKey(key.join("/"));
    const object = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });
    if (!object || object.status !== ObjectStatus.ACTIVE) {
      throw new AppError("对象不存在", 404, "OBJECT_NOT_FOUND");
    }

    const read = await readStoredObject(object.storageKey, request.headers.get("range"));
    return createDownloadResponse(read, {
      fileName: object.originalName,
      mimeType: object.mimeType,
      etag: object.etag,
    });
  } catch (error) {
    return toS3OrJsonErrorResponse(error, s3);
  }
}

export async function HEAD(request: Request, context: RouteContext) {
  let s3 = false;
  try {
    const auth = await resolveRouteAuth(request, "read");
    s3 = auth.s3;
    const { bucket: bucketSlug, key } = await context.params;
    const bucket = await resolveBucket(bucketSlug, auth.user);

    if (!key?.length) {
      if (auth.s3) {
        return new Response(null, { status: 200, headers: S3_CORS_HEADERS });
      }
      const response = await GET(request, context);
      return new Response(null, { status: response.status, headers: response.headers });
    }

    const objectKey = normalizeObjectKey(key.join("/"));
    const object = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });
    if (!object || object.status !== ObjectStatus.ACTIVE) {
      throw new AppError("对象不存在", 404, "OBJECT_NOT_FOUND");
    }

    const headers = new Headers(S3_CORS_HEADERS);
    headers.set("Content-Length", String(object.sizeBytes));
    headers.set("Content-Type", safeServedMimeType(object.mimeType));
    headers.set("ETag", `"${object.etag}"`);
    headers.set("Last-Modified", object.updatedAt.toUTCString());
    headers.set("Accept-Ranges", "bytes");
    return new Response(null, { status: 200, headers });
  } catch (error) {
    return toS3OrJsonErrorResponse(error, s3);
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  let storageKey: string | null = null;
  let s3 = false;

  try {
    const auth = await resolveRouteAuth(request, "write");
    s3 = auth.s3;
    const user = auth.user;
    const context = getRequestContext(request);
    const policy = await getSystemPolicy();
    const { bucket: bucketSlug, key } = await params;
    if (!key?.length) throw new AppError("缺少对象键", 400, "OBJECT_KEY_REQUIRED");

    const bucket = await resolveBucket(bucketSlug, user);
    if (bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("归档的存储桶不能上传对象", 409, "BUCKET_ARCHIVED");
    }

    await assertUploadRateLimit({
      userId: user.id,
      ipAddress: context.ipAddress || "unknown",
      userLimitPerMinute: policy.uploadRateLimitPerUserPerMinute,
      ipLimitPerMinute: policy.uploadRateLimitPerIpPerMinute,
    });

    const objectKey = normalizeObjectKey(key.join("/"));
    const existing = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });

    const allowOverwrite =
      auth.s3 ||
      bucket.versioningEnabled ||
      request.headers.get("x-allow-overwrite") === "1";
    if (existing?.status === ObjectStatus.ACTIVE && !allowOverwrite) {
      throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");
    }

    const mimeType = (request.headers.get("content-type") || "application/octet-stream").slice(0, 191);
    const originalName = objectNameFromKey(objectKey);
    const contentLengthValue = request.headers.get("content-length");
    const contentLength = contentLengthValue ? Number(contentLengthValue) : null;

    assertPolicyOrThrow(policy, {
      fileName: originalName,
      objectKey,
      mimeType,
      sizeBytes: contentLength,
    });

    const uploadedStorageKey = createStorageKey(bucket.id);
    storageKey = uploadedStorageKey;
    const streamLimit = policy.maxUploadBytes;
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
              metadata: { uploadSource: "s3-api" },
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
              metadata: { uploadSource: "s3-api" },
            },
          });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "object.upload",
          resourceType: "object",
          resourceId: object.id,
          summary: `S3 API 上传 ${objectKey}`,
          metadata: { bucketId: bucket.id, objectKey },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });

      const keepPreviousStorage =
        currentObject?.status === ObjectStatus.ACTIVE && bucket.versioningEnabled;

      return {
        object,
        previousStorageKey:
          keepPreviousStorage || currentObject?.storageKey === uploadedStorageKey
            ? null
            : currentObject?.storageKey ?? null,
      };
    });

    if (committed.previousStorageKey) {
      await removeStoredObject(committed.previousStorageKey);
    }

    dispatchWebhook(bucket.ownerId, "object.upload", {
      objectId: committed.object.id,
      bucketId: bucket.id,
      objectKey,
      sizeBytes: stored.sizeBytes,
    });

    if (auth.s3) {
      return new Response(null, {
        status: 200,
        headers: {
          ...S3_CORS_HEADERS,
          ETag: `"${committed.object.etag}"`,
        },
      });
    }

    return Response.json(
      { object: serializeObject(committed.object) },
      { status: existing ? 200 : 201 },
    );
  } catch (error) {
    if (storageKey) await removeStoredObject(storageKey).catch(() => undefined);
    if (hasErrorCode(error, "P2002")) {
      return toS3OrJsonErrorResponse(
        new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS"),
        s3,
      );
    }
    return toS3OrJsonErrorResponse(error, s3);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  let s3 = false;
  try {
    const auth = await resolveRouteAuth(request, "write");
    s3 = auth.s3;
    const user = auth.user;
    const context = getRequestContext(request);
    const { bucket: bucketSlug, key } = await params;
    if (!key?.length) throw new AppError("缺少对象键", 400, "OBJECT_KEY_REQUIRED");

    const bucket = await resolveBucket(bucketSlug, user);
    const objectKey = normalizeObjectKey(key.join("/"));
    const object = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });
    if (!object || object.status !== ObjectStatus.ACTIVE) {
      throw new AppError("对象不存在", 404, "OBJECT_NOT_FOUND");
    }

    await db.$transaction(async (tx) =>
      softDeleteObjectInTx(tx, {
        objectId: object.id,
        objectKey: object.objectKey,
        actorUserId: user.id,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      }),
    );

    dispatchWebhook(bucket.ownerId, "object.delete", {
      objectId: object.id,
      bucketId: bucket.id,
      objectKey,
    });

    if (auth.s3) {
      return new Response(null, { status: 204, headers: S3_CORS_HEADERS });
    }

    return Response.json({ ok: true });
  } catch (error) {
    return toS3OrJsonErrorResponse(error, s3);
  }
}
