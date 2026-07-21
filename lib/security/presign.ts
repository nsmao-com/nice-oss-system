import { createHmac, timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";
import { AppError } from "@/lib/http/errors";

const DEFAULT_TTL_SECONDS = 15 * 60;
const MAX_TTL_SECONDS = 7 * 24 * 60 * 60;

function signingKey() {
  return Buffer.from(env.shareEncryptionKey, "hex");
}

function signPayload(payload: string) {
  return createHmac("sha256", signingKey()).update(payload).digest("base64url");
}

export function createObjectPresign(input: {
  objectId: string;
  userId: string;
  expiresInSeconds?: number;
}) {
  const ttl = Math.min(
    Math.max(input.expiresInSeconds ?? DEFAULT_TTL_SECONDS, 30),
    MAX_TTL_SECONDS,
  );
  const expires = Math.floor(Date.now() / 1000) + ttl;
  const payload = `v1.${input.objectId}.${input.userId}.${expires}`;
  const signature = signPayload(payload);
  return {
    expiresAt: new Date(expires * 1000),
    expiresInSeconds: ttl,
    query: {
      expires: String(expires),
      uid: input.userId,
      sig: signature,
    },
  };
}

export function buildPresignedDownloadPath(objectId: string, query: Record<string, string>) {
  const params = new URLSearchParams(query);
  return `/api/objects/${objectId}/download?${params.toString()}`;
}

export function verifyObjectPresign(input: {
  objectId: string;
  expires: string | null;
  uid: string | null;
  sig: string | null;
}) {
  if (!input.expires || !input.uid || !input.sig) {
    throw new AppError("预签名参数不完整", 401, "PRESIGN_INVALID");
  }
  const expires = Number(input.expires);
  if (!Number.isFinite(expires) || expires * 1000 <= Date.now()) {
    throw new AppError("预签名链接已过期", 401, "PRESIGN_EXPIRED");
  }

  const payload = `v1.${input.objectId}.${input.uid}.${expires}`;
  const expected = Buffer.from(signPayload(payload));
  const received = Buffer.from(input.sig);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new AppError("预签名无效", 401, "PRESIGN_INVALID");
  }

  return { userId: input.uid, expiresAt: new Date(expires * 1000) };
}
