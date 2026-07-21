import { ShareType, UserRole } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleBucket, requireAccessibleObject } from "@/lib/permissions";
import { encryptShareToken, randomToken, sha256 } from "@/lib/security/crypto";
import { parseIpAllowlistInput } from "@/lib/security/ip-allowlist";
import { shareUrl, shareUrlsFromEncrypted, shareViewUrl } from "@/lib/shares";
import { getSystemPolicy } from "@/lib/system-policy";
import { dispatchWebhook } from "@/lib/webhooks";
import { shareCreateSchema } from "@/lib/validations";

function serializeShareRow(
  share: {
    id: string;
    shareType: ShareType;
    objectId: string | null;
    bucketId: string | null;
    prefix: string | null;
    label: string | null;
    expiresAt: Date | null;
    maxDownloads: number | null;
    downloadCount: number;
    allowedIps?: unknown;
    isActive: boolean;
    lastDownloadAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    passwordHash: string | null;
    tokenEncrypted: string;
    object: {
      id: string;
      objectKey: string;
      originalName: string;
      sizeBytes: bigint;
      mimeType: string;
      status: string;
      bucket: { id: string; name: string; slug: string };
    } | null;
    bucket: { id: string; name: string; slug: string } | null;
    createdBy: { id: string; displayName: string; username: string };
  },
  token?: string,
) {
  const isPrefix = share.shareType === ShareType.PREFIX;
  const fileName = isPrefix
    ? share.prefix || "folder"
    : share.object?.originalName || share.object?.objectKey || "file";
  const urls = token
    ? {
        direct: shareUrl(token),
        directWithSuffix: shareUrl(token, fileName, true),
        page: shareViewUrl(token),
      }
    : shareUrlsFromEncrypted(share.tokenEncrypted, fileName);

  return {
    id: share.id,
    shareType: share.shareType,
    objectId: share.objectId,
    bucketId: share.bucketId,
    prefix: share.prefix,
    label: share.label,
    expiresAt: share.expiresAt,
    maxDownloads: share.maxDownloads,
    downloadCount: share.downloadCount,
    allowedIps: Array.isArray(share.allowedIps)
      ? (share.allowedIps as unknown[]).map((item) => String(item))
      : [],
    isActive: share.isActive,
    lastDownloadAt: share.lastDownloadAt,
    createdAt: share.createdAt,
    updatedAt: share.updatedAt,
    passwordProtected: Boolean(share.passwordHash),
    object: share.object
      ? {
          id: share.object.id,
          objectKey: share.object.objectKey,
          originalName: share.object.originalName,
          sizeBytes: share.object.sizeBytes.toString(),
          mimeType: share.object.mimeType,
          status: share.object.status,
          bucket: share.object.bucket,
        }
      : null,
    bucket: share.bucket,
    createdBy: share.createdBy,
    url: urls.direct,
    urlWithSuffix: urls.directWithSuffix,
    pageUrl: urls.page,
    listingUrl: isPrefix ? `/api/share/${token ?? ""}/listing` : null,
  };
}

export async function GET(request: Request) {
  try {
    const user = await requireApiUser(request, "read");
    const url = new URL(request.url);
    const objectId = url.searchParams.get("objectId")?.trim() || null;
    const activeOnly = url.searchParams.get("active") === "1";

    if (objectId) {
      await requireAccessibleObject(objectId, user);
    }

    const ownershipWhere =
      user.role === UserRole.ADMIN
        ? {}
        : {
            OR: [
              { object: { bucket: { ownerId: user.id } } },
              { bucket: { ownerId: user.id } },
            ],
          };

    const shares = await db.shareLink.findMany({
      where: {
        ...ownershipWhere,
        ...(objectId ? { objectId, shareType: ShareType.OBJECT } : {}),
        ...(activeOnly ? { isActive: true } : {}),
      },
      include: {
        object: { include: { bucket: { select: { id: true, name: true, slug: true } } } },
        bucket: { select: { id: true, name: true, slug: true } },
        createdBy: { select: { id: true, displayName: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return Response.json({
      shares: shares.map((share) => serializeShareRow(share)),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "share");
    const context = getRequestContext(request);
    const policy = await getSystemPolicy();
    const input = shareCreateSchema.parse(await readJson<unknown>(request));

    if (policy.maintenanceMode) {
      throw new AppError(policy.maintenanceMessage || "系统维护中，请稍后再试。", 503, "MAINTENANCE_MODE");
    }

    if ((policy.requireSharePassword || !policy.allowAnonymousShares) && !input.password) {
      throw new AppError("系统要求外链必须设置密码", 400, "SHARE_PASSWORD_REQUIRED");
    }

    const activeShareCount = await db.shareLink.count({
      where: { isActive: true, createdById: user.id },
    });
    if (activeShareCount >= policy.maxActiveSharesPerUser) {
      throw new AppError(
        `每个账号最多保留 ${policy.maxActiveSharesPerUser} 条有效外链`,
        413,
        "SHARE_LIMIT",
      );
    }

    let expiresAt: Date | null = null;
    const now = new Date();
    const maxExpiryMs = policy.maxShareExpiryDays * 24 * 60 * 60 * 1000;
    if (input.expiresAt) {
      expiresAt = new Date(input.expiresAt);
      if (!Number.isFinite(expiresAt.getTime())) {
        throw new AppError("过期时间无效", 400, "INVALID_EXPIRY");
      }
      if (expiresAt <= now) {
        throw new AppError("过期时间必须晚于当前时间", 400, "INVALID_EXPIRY");
      }
      if (expiresAt.getTime() > now.getTime() + maxExpiryMs) {
        throw new AppError(`分享有效期不能超过 ${policy.maxShareExpiryDays} 天`, 400, "INVALID_EXPIRY");
      }
    }

    const token = randomToken(32);
    const passwordHash = input.password ? await hashPassword(input.password) : null;
    const allowedIps = parseIpAllowlistInput(input.allowedIps ?? []);
    const isPrefixShare = "bucketId" in input;

    if (isPrefixShare) {
      const bucket = await requireAccessibleBucket(input.bucketId, user);
      const share = await db.$transaction(async (tx) => {
        const created = await tx.shareLink.create({
          data: {
            shareType: ShareType.PREFIX,
            bucketId: bucket.id,
            prefix: input.prefix,
            objectId: null,
            createdById: user.id,
            label: input.label,
            tokenHash: sha256(token),
            tokenEncrypted: encryptShareToken(token),
            passwordHash,
            expiresAt,
            maxDownloads: input.maxDownloads ?? null,
            allowedIps: allowedIps.length ? allowedIps : undefined,
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            action: "share.create",
            resourceType: "share",
            resourceId: created.id,
            summary: `为目录 ${input.prefix || "/"} 创建外链`,
            metadata: {
              bucketId: bucket.id,
              prefix: input.prefix,
              shareType: ShareType.PREFIX,
            },
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
          },
        });
        return created;
      });

      dispatchWebhook(bucket.ownerId, "share.create", {
        shareId: share.id,
        shareType: ShareType.PREFIX,
        bucketId: bucket.id,
        prefix: input.prefix,
      });

      const full = await db.shareLink.findUniqueOrThrow({
        where: { id: share.id },
        include: {
          object: { include: { bucket: { select: { id: true, name: true, slug: true } } } },
          bucket: { select: { id: true, name: true, slug: true } },
          createdBy: { select: { id: true, displayName: true, username: true } },
        },
      });

      return Response.json({ share: serializeShareRow(full, token) }, { status: 201 });
    }

    const object = await requireAccessibleObject(input.objectId, user);
    const share = await db.$transaction(async (tx) => {
      const created = await tx.shareLink.create({
        data: {
          shareType: ShareType.OBJECT,
          objectId: object.id,
          createdById: user.id,
          label: input.label,
          tokenHash: sha256(token),
          tokenEncrypted: encryptShareToken(token),
          passwordHash,
          expiresAt,
          maxDownloads: input.maxDownloads ?? null,
          allowedIps: allowedIps.length ? allowedIps : undefined,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "share.create",
          resourceType: "share",
          resourceId: created.id,
          summary: `为对象 ${object.objectKey} 创建外链`,
          metadata: {
            objectId: object.id,
            expiresAt: expiresAt?.toISOString() ?? null,
            maxDownloads: input.maxDownloads ?? null,
            passwordProtected: Boolean(input.password),
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return created;
    });

    dispatchWebhook(object.bucket.ownerId, "share.create", {
      shareId: share.id,
      shareType: ShareType.OBJECT,
      objectId: object.id,
      bucketId: object.bucketId,
    });

    const full = await db.shareLink.findUniqueOrThrow({
      where: { id: share.id },
      include: {
        object: { include: { bucket: { select: { id: true, name: true, slug: true } } } },
        bucket: { select: { id: true, name: true, slug: true } },
        createdBy: { select: { id: true, displayName: true, username: true } },
      },
    });

    return Response.json({ share: serializeShareRow(full, token) }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
