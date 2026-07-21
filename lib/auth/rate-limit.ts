import { db } from "@/lib/db";
import { AppError } from "@/lib/http/errors";
import { sha256 } from "@/lib/security/crypto";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_IDENTITY_LIMIT = 5;
const LOGIN_IP_LIMIT = 12;

const SHARE_WINDOW_MS = 15 * 60 * 1000;
const SHARE_TOKEN_LIMIT = 8;
const SHARE_IP_LIMIT = 20;

export function loginIdentityHash(identity: string) {
  return sha256(identity.trim().toLowerCase());
}

export function shareUnlockIdentityHash(token: string) {
  return sha256(`share-unlock:${token.trim()}`);
}

function shareUnlockIpHash(ipAddress: string) {
  return sha256(`share-unlock-ip:${ipAddress}`);
}

export async function assertLoginAllowed(identityHash: string, ipAddress: string) {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const [identityFailures, ipFailures] = await Promise.all([
    db.authAttempt.count({
      where: { identityHash, successful: false, createdAt: { gte: since } },
    }),
    db.authAttempt.count({
      where: { ipAddress, successful: false, createdAt: { gte: since } },
    }),
  ]);

  if (identityFailures >= LOGIN_IDENTITY_LIMIT || ipFailures >= LOGIN_IP_LIMIT) {
    throw new AppError("登录尝试过于频繁，请稍后再试", 429, "LOGIN_RATE_LIMITED");
  }
}

export async function recordLoginAttempt(
  identityHash: string,
  ipAddress: string,
  successful: boolean,
) {
  await db.authAttempt.create({ data: { identityHash, ipAddress, successful } });
}

export async function assertShareUnlockAllowed(token: string, ipAddress: string) {
  const since = new Date(Date.now() - SHARE_WINDOW_MS);
  const identityHash = shareUnlockIdentityHash(token);
  const ipHash = shareUnlockIpHash(ipAddress);

  const [tokenFailures, ipFailures] = await Promise.all([
    db.authAttempt.count({
      where: { identityHash, successful: false, createdAt: { gte: since } },
    }),
    db.authAttempt.count({
      where: { identityHash: ipHash, successful: false, createdAt: { gte: since } },
    }),
  ]);

  if (tokenFailures >= SHARE_TOKEN_LIMIT || ipFailures >= SHARE_IP_LIMIT) {
    throw new AppError("解锁尝试过于频繁，请稍后再试", 429, "SHARE_UNLOCK_RATE_LIMITED");
  }
}

export async function recordShareUnlockAttempt(
  token: string,
  ipAddress: string,
  successful: boolean,
) {
  const identityHash = shareUnlockIdentityHash(token);
  const ipHash = shareUnlockIpHash(ipAddress);
  await db.authAttempt.createMany({
    data: [
      { identityHash, ipAddress, successful },
      { identityHash: ipHash, ipAddress, successful },
    ],
  });
}

const ACTION_WINDOW_MS = 60 * 1000;

function actionIdentityHash(action: string, userId: string) {
  return sha256(`action:${action}:${userId}`);
}

function actionIpHash(action: string, ipAddress: string) {
  return sha256(`action-ip:${action}:${ipAddress}`);
}

/** Generic per-user / per-IP action rate limit using auth_attempts. */
export async function assertActionRateLimit(input: {
  action: string;
  userId: string;
  ipAddress: string;
  userLimit: number;
  ipLimit: number;
  windowMs?: number;
  message?: string;
  code?: string;
}) {
  if (input.userLimit <= 0 && input.ipLimit <= 0) return;

  const windowMs = input.windowMs ?? ACTION_WINDOW_MS;
  const since = new Date(Date.now() - windowMs);
  const userHash = actionIdentityHash(input.action, input.userId);
  const ipHash = actionIpHash(input.action, input.ipAddress);

  const [userCount, ipCount] = await Promise.all([
    input.userLimit > 0
      ? db.authAttempt.count({
          where: { identityHash: userHash, successful: true, createdAt: { gte: since } },
        })
      : Promise.resolve(0),
    input.ipLimit > 0
      ? db.authAttempt.count({
          where: { identityHash: ipHash, successful: true, createdAt: { gte: since } },
        })
      : Promise.resolve(0),
  ]);

  if (
    (input.userLimit > 0 && userCount >= input.userLimit) ||
    (input.ipLimit > 0 && ipCount >= input.ipLimit)
  ) {
    throw new AppError(
      input.message || "操作过于频繁，请稍后再试",
      429,
      input.code || "ACTION_RATE_LIMITED",
    );
  }

  await db.authAttempt.createMany({
    data: [
      { identityHash: userHash, ipAddress: input.ipAddress, successful: true },
      { identityHash: ipHash, ipAddress: input.ipAddress, successful: true },
    ],
  });
}

export async function assertUploadRateLimit(input: {
  userId: string;
  ipAddress: string;
  userLimitPerMinute: number;
  ipLimitPerMinute: number;
}) {
  await assertActionRateLimit({
    action: "upload",
    userId: input.userId,
    ipAddress: input.ipAddress,
    userLimit: input.userLimitPerMinute,
    ipLimit: input.ipLimitPerMinute,
    message: "上传过于频繁，请稍后再试",
    code: "UPLOAD_RATE_LIMITED",
  });
}

export async function assertShareDownloadRateLimit(input: {
  shareId: string;
  ipAddress: string;
  ipLimitPerMinute: number;
}) {
  if (input.ipLimitPerMinute <= 0) return;
  await assertActionRateLimit({
    action: `share-dl:${input.shareId}`,
    userId: input.shareId,
    ipAddress: input.ipAddress,
    userLimit: 0,
    ipLimit: input.ipLimitPerMinute,
    message: "下载过于频繁，请稍后再试",
    code: "SHARE_DOWNLOAD_RATE_LIMITED",
  });
}
