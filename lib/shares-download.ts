import { cookies } from "next/headers";

import { DownloadResult, DownloadType, ObjectStatus, ShareType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { logDownloadEvent, shouldCountDownloadRequest } from "@/lib/download-log";
import { createDownloadResponse } from "@/lib/http/download";
import { AppError } from "@/lib/http/errors";
import { getRequestContext } from "@/lib/http/request";
import { verifyShareGrant } from "@/lib/security/crypto";
import { assertShareDownloadRateLimit } from "@/lib/auth/rate-limit";
import { requireUsableShare, shareGrantCookieName } from "@/lib/shares";
import { objectKeyMatchesSharePrefix } from "@/lib/shares-prefix";
import { readStoredObject } from "@/lib/storage";
import { getSystemPolicy } from "@/lib/system-policy";

/**
 * Stream a share as an attachment download.
 * Password-protected shares require a prior unlock grant cookie.
 */
export async function serveShareDownload(token: string, request: Request) {
  const context = getRequestContext(request);
  const share = await requireUsableShare(token, context.ipAddress);
  const policy = await getSystemPolicy();
  await assertShareDownloadRateLimit({
    shareId: share.id,
    ipAddress: context.ipAddress || "unknown",
    ipLimitPerMinute: policy.shareDownloadRateLimitPerIpPerMinute,
  });

  if (share.passwordHash) {
    const grant = (await cookies()).get(shareGrantCookieName(share.id))?.value;
    if (!verifyShareGrant(grant, share.id)) {
      throw new AppError("请输入分享密码后再下载", 401, "SHARE_PASSWORD_REQUIRED");
    }
  }

  let targetObject = share.object;

  if (share.shareType === ShareType.PREFIX) {
    const objectKey = new URL(request.url).searchParams.get("objectKey");
    if (!objectKey) {
      throw new AppError("目录分享下载需要 objectKey 参数", 400, "OBJECT_KEY_REQUIRED");
    }
    if (!objectKeyMatchesSharePrefix(objectKey, share.prefix ?? "")) {
      throw new AppError("对象不在分享目录范围内", 403, "SHARE_PREFIX_DENIED");
    }
    const object = await db.storageObject.findFirst({
      where: {
        bucketId: share.bucketId!,
        objectKey,
        status: ObjectStatus.ACTIVE,
      },
    });
    if (!object) throw new AppError("对象不存在", 404, "OBJECT_NOT_FOUND");
    targetObject = { ...object, bucket: share.bucket! };
  }

  if (!targetObject) {
    throw new AppError("分享对象不可用", 410, "SHARE_INACTIVE");
  }

  const rangeHeader = request.headers.get("range");
  const countThisRequest = shouldCountDownloadRequest(rangeHeader);
  const read = await readStoredObject(targetObject.storageKey, rangeHeader);

  if (countThisRequest) {
    const updated = await db.shareLink.updateMany({
      where: {
        id: share.id,
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        ...(share.maxDownloads === null ? {} : { downloadCount: { lt: share.maxDownloads } }),
      },
      data: { downloadCount: { increment: 1 }, lastDownloadAt: new Date() },
    });

    if (updated.count !== 1) {
      read.stream.destroy();
      await logDownloadEvent({
        objectId: targetObject.id,
        shareLinkId: share.id,
        downloadType: DownloadType.SHARED,
        result: DownloadResult.DENIED,
        bytesServed: 0,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
      throw new AppError("分享链接已失效或次数已用完", 410, "SHARE_UNAVAILABLE");
    }

    await logDownloadEvent({
      objectId: targetObject.id,
      shareLinkId: share.id,
      downloadType: DownloadType.SHARED,
      result: DownloadResult.SERVED,
      bytesServed: read.end - read.start + 1,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });
  } else if (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads) {
    read.stream.destroy();
    throw new AppError("分享链接已失效或次数已用完", 410, "SHARE_UNAVAILABLE");
  }

  const response = createDownloadResponse(
    read,
    {
      fileName: targetObject.originalName,
      mimeType: targetObject.mimeType,
      etag: targetObject.etag,
    },
    "private, no-store",
  );

  if (share.maxDownloads !== null) {
    response.headers.set(
      "X-Share-Downloads-Remaining",
      String(Math.max(share.maxDownloads - share.downloadCount - (countThisRequest ? 1 : 0), 0)),
    );
  }

  return response;
}
