import path from "node:path";

import { BucketStatus, ObjectStatus, ShareType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/http/errors";
import { decryptShareToken, sha256 } from "@/lib/security/crypto";
import { assertIpAllowlist, normalizeIpAllowlist } from "@/lib/security/ip-allowlist";

export function shareDisplayLabel(share: {
  label?: string | null;
  prefix?: string | null;
  shareType?: ShareType;
  object?: { objectKey: string; originalName: string } | null;
}) {
  if (share.label) return share.label;
  if (share.shareType === ShareType.PREFIX) return share.prefix || "目录分享";
  return share.object?.originalName || share.object?.objectKey || "分享";
}

export function shareGrantCookieName(shareId: string) {
  return `nice_oss_share_${shareId}`;
}

export type ShareLinkMode = "direct" | "page";

/**
 * Tokens are base64url (no dots). A cosmetic file suffix like `.zip` / `.tar.gz`
 * may be appended for package managers; strip it before lookup.
 */
export function normalizeShareToken(raw: string) {
  let value = raw.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    // keep raw trim when URI decoding fails
  }
  const dot = value.indexOf(".");
  return dot === -1 ? value : value.slice(0, dot);
}

/** Safe URL suffix derived from a file name (e.g. `.zip`, `.tar.gz`). */
export function shareFileSuffix(fileName: string) {
  const base = path.posix.basename(fileName.replaceAll("\\", "/")).trim().toLowerCase();
  const firstDot = base.indexOf(".");
  if (firstDot <= 0) return "";
  const suffix = base.slice(firstDot);
  if (suffix.length > 32 || !/^\.[a-z0-9._+-]+$/.test(suffix)) return "";
  return suffix;
}

/** Direct download URL — default mode, suitable for Baota / curl / package sources. */
export function shareUrl(token: string, fileName?: string, withSuffix = false) {
  const suffix = withSuffix && fileName ? shareFileSuffix(fileName) : "";
  return new URL(`/s/${token}${suffix}`, env.appUrl).toString();
}

/** Detail page URL — shows file meta then download. */
export function shareViewUrl(token: string) {
  return new URL(`/s/${normalizeShareToken(token)}/view`, env.appUrl).toString();
}

export function shareUrlFromEncrypted(
  tokenEncrypted: string,
  mode: ShareLinkMode = "direct",
  fileName?: string,
  withSuffix = false,
) {
  const token = decryptShareToken(tokenEncrypted);
  return mode === "page" ? shareViewUrl(token) : shareUrl(token, fileName, withSuffix);
}

export function shareUrlsFromEncrypted(tokenEncrypted: string, fileName?: string) {
  const token = decryptShareToken(tokenEncrypted);
  return {
    direct: shareUrl(token),
    directWithSuffix: shareUrl(token, fileName, true),
    page: shareViewUrl(token),
  };
}

export async function requireUsableShare(token: string, clientIp?: string | null) {
  const normalized = normalizeShareToken(token);
  const share = await db.shareLink.findUnique({
    where: { tokenHash: sha256(normalized) },
    include: {
      object: { include: { bucket: true } },
      bucket: true,
      createdBy: { select: { displayName: true } },
    },
  });

  if (!share) throw new AppError("分享链接不存在", 404, "SHARE_NOT_FOUND");
  if (!share.isActive) {
    throw new AppError("分享链接已失效", 410, "SHARE_INACTIVE");
  }
  if (share.expiresAt && share.expiresAt <= new Date()) {
    throw new AppError("分享链接已过期", 410, "SHARE_EXPIRED");
  }
  if (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads) {
    throw new AppError("分享链接的下载次数已用完", 410, "SHARE_LIMIT_REACHED");
  }

  assertIpAllowlist(clientIp, normalizeIpAllowlist(share.allowedIps), "当前 IP 无权访问此外链");

  if (share.shareType === ShareType.PREFIX) {
    if (!share.bucket || share.bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("分享链接已失效", 410, "SHARE_INACTIVE");
    }
    if (share.prefix == null) {
      throw new AppError("分享前缀无效", 410, "SHARE_INACTIVE");
    }
    return share;
  }

  if (
    !share.object ||
    share.object.status !== ObjectStatus.ACTIVE ||
    share.object.bucket.status !== BucketStatus.ACTIVE
  ) {
    throw new AppError("分享链接已失效", 410, "SHARE_INACTIVE");
  }

  return share;
}

export { decryptShareToken };
