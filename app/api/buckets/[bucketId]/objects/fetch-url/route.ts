import { BucketStatus, ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { assertUploadRateLimit } from "@/lib/auth/rate-limit";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";
import { fetchSafeRemoteUrl } from "@/lib/security/ssrf";
import { assertPolicyOrThrow, assertUploadedPayloadSafe } from "@/lib/security/upload-guard";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { createStorageKey, removeStoredObject, writeStoredBuffer } from "@/lib/storage";
import { normalizePrefix } from "@/lib/storage/prefix";
import { getSystemPolicy } from "@/lib/system-policy";
import { fetchUrlUploadSchema } from "@/lib/validations";
import { dispatchWebhook } from "@/lib/webhooks";
import { snapshotCurrentVersion } from "@/lib/versions";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketId: string }> };

const FETCH_TIMEOUT_MS = 60_000;

function guessFileNameFromUrl(rawUrl: string) {
  try {
    const pathname = new URL(rawUrl).pathname;
    const base = pathname.split("/").filter(Boolean).at(-1);
    if (base) return decodeURIComponent(base).slice(0, 255);
  } catch {
    // ignore
  }
  return `remote-${Date.now()}`;
}

export async function POST(request: Request, { params }: RouteContext) {
  let storageKey: string | null = null;
  let previousStorageKey: string | null = null;

  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    const bucket = await requireAccessibleBucket(bucketId, user);
    if (bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("归档的存储桶不能上传对象", 409, "BUCKET_ARCHIVED");
    }

    const policy = await getSystemPolicy();
    await assertUploadRateLimit({
      userId: user.id,
      ipAddress: context.ipAddress || "unknown",
      userLimitPerMinute: policy.uploadRateLimitPerUserPerMinute,
      ipLimitPerMinute: policy.uploadRateLimitPerIpPerMinute,
    });

    const prefix = normalizePrefix(new URL(request.url).searchParams.get("prefix"));
    const input = fetchUrlUploadSchema.parse(await readJson<unknown>(request));
    const remoteUrl = input.url;
    const fileName = guessFileNameFromUrl(remoteUrl);
    const objectKey = normalizeObjectKey(input.objectKey || `${prefix}${fileName}`);

    // Conflict check BEFORE remote download — avoid wasting bandwidth/CPU.
    const existing = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });
    const existsActive = existing?.status === ObjectStatus.ACTIVE;
    if (existsActive && !bucket.versioningEnabled && !input.allowOverwrite) {
      throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let remote: Response;
    try {
      remote = await fetchSafeRemoteUrl(remoteUrl, {
        signal: controller.signal,
        headers: { "User-Agent": "NiceOSS-FetchUrl/1.0" },
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new AppError("拉取远程文件超时", 504, "FETCH_URL_TIMEOUT");
      }
      throw new AppError("无法访问远程地址", 502, "FETCH_URL_FAILED");
    } finally {
      clearTimeout(timer);
    }

    if (!remote.ok) {
      throw new AppError(`远程服务器返回 ${remote.status}`, 502, "FETCH_URL_BAD_STATUS");
    }

    const contentLengthHeader = remote.headers.get("content-length");
    const contentLength = contentLengthHeader ? Number(contentLengthHeader) : null;
    if (contentLength !== null && Number.isFinite(contentLength) && contentLength > policy.maxUploadBytes) {
      throw new AppError("远程文件超过系统上传上限", 413, "UPLOAD_TOO_LARGE");
    }

    const arrayBuffer = await remote.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.byteLength > policy.maxUploadBytes) {
      throw new AppError("远程文件超过系统上传上限", 413, "UPLOAD_TOO_LARGE");
    }

    const mimeType = (remote.headers.get("content-type") || "application/octet-stream")
      .split(";")[0]
      .trim()
      .slice(0, 191);

    assertPolicyOrThrow(policy, {
      fileName,
      objectKey,
      mimeType,
      sizeBytes: buffer.byteLength,
    });
    await assertUploadedPayloadSafe({
      policy,
      fileName,
      objectKey,
      mimeType,
      buffer,
    });

    const usage = await db.storageObject.aggregate({
      where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: bucket.ownerId } },
      _sum: { sizeBytes: true },
    });
    const usedBytes = usage._sum.sizeBytes ?? BigInt(0);
    const remainingBytes = bucket.owner.storageQuotaBytes - usedBytes;
    const replaceBytes =
      existsActive && existing && !bucket.versioningEnabled ? existing.sizeBytes : BigInt(0);
    if (BigInt(buffer.byteLength) - replaceBytes > remainingBytes) {
      throw new AppError("文件大小超过账号剩余配额", 413, "STORAGE_QUOTA_EXCEEDED");
    }

    const uploadedStorageKey = createStorageKey(bucket.id);
    storageKey = uploadedStorageKey;
    const stored = await writeStoredBuffer(buffer, uploadedStorageKey, policy.maxUploadBytes);

    const object = await db.$transaction(async (tx) => {
      if (existsActive && existing && bucket.versioningEnabled) {
        await snapshotCurrentVersion(tx, existing, user.id);
      }

      if (existing) {
        if (existsActive && !bucket.versioningEnabled) {
          previousStorageKey = existing.storageKey;
        }
        return tx.storageObject.update({
          where: { id: existing.id },
          data: {
            uploadedById: user.id,
            storageKey: uploadedStorageKey,
            sizeBytes: stored.sizeBytes,
            mimeType,
            checksumSha256: stored.checksumSha256,
            etag: stored.etag,
            originalName: objectNameFromKey(objectKey),
            status: ObjectStatus.ACTIVE,
            deletedAt: null,
          },
        });
      }

      return tx.storageObject.create({
        data: {
          bucketId: bucket.id,
          uploadedById: user.id,
          objectKey,
          originalName: objectNameFromKey(objectKey),
          storageKey: uploadedStorageKey,
          sizeBytes: stored.sizeBytes,
          mimeType,
          checksumSha256: stored.checksumSha256,
          etag: stored.etag,
          status: ObjectStatus.ACTIVE,
        },
      });
    });

    if (previousStorageKey && previousStorageKey !== uploadedStorageKey) {
      await removeStoredObject(previousStorageKey).catch(() => undefined);
    }

    await db.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "object.fetch_url",
        resourceType: "object",
        resourceId: object.id,
        summary: `从 URL 拉取对象 ${objectKey}`,
        metadata: { objectKey, sourceUrl: remoteUrl, sizeBytes: stored.sizeBytes },
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    storageKey = null;
    void dispatchWebhook(user.id, "object.upload", { objectId: object.id, objectKey, source: "fetch_url" });
    return Response.json({ object: serializeObject(object) }, { status: 201 });
  } catch (error) {
    if (storageKey) await removeStoredObject(storageKey).catch(() => undefined);
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
