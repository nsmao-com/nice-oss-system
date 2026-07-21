import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { env } from "@/lib/env";

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

function encryptionKey() {
  return Buffer.from(env.shareEncryptionKey, "hex");
}

export function encryptShareToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptShareToken(payload: string) {
  const [version, ivValue, tagValue, encryptedValue] = payload.split(".");

  if (version !== "v1" || !ivValue || !tagValue || !encryptedValue) {
    throw new Error("Invalid encrypted share token.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function createShareGrant(shareId: string, expiresAt: Date) {
  const payload = Buffer.from(`${shareId}.${expiresAt.getTime()}`, "utf8").toString("base64url");
  const signature = createHmac("sha256", env.sessionSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyShareGrant(grant: string | undefined, shareId: string) {
  if (!grant) return false;

  const [payload, signature] = grant.split(".");
  if (!payload || !signature) return false;

  const expected = createHmac("sha256", env.sessionSecret).update(payload).digest();
  const received = Buffer.from(signature, "base64url");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return false;

  const decoded = Buffer.from(payload, "base64url").toString("utf8");
  const splitAt = decoded.lastIndexOf(".");
  if (splitAt < 1) return false;

  const payloadShareId = decoded.slice(0, splitAt);
  const expiresAt = Number(decoded.slice(splitAt + 1));

  return payloadShareId === shareId && Number.isFinite(expiresAt) && expiresAt > Date.now();
}
