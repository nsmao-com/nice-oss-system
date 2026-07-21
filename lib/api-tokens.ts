import { randomBytes } from "node:crypto";

import type { User } from "@/generated/prisma/client";
import { UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { encryptShareToken, sha256 } from "@/lib/security/crypto";

export const API_TOKEN_SCOPES = ["read", "write", "share"] as const;
export type ApiTokenScope = (typeof API_TOKEN_SCOPES)[number];

export function parseScopes(value: unknown): ApiTokenScope[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is ApiTokenScope =>
    API_TOKEN_SCOPES.includes(item as ApiTokenScope),
  );
}

export function hasApiTokenScopes(owned: ApiTokenScope[], required: ApiTokenScope[]) {
  return required.every((scope) => owned.includes(scope));
}

/** Create S3-compatible Access Key / Secret (also usable as Bearer token). */
export function createApiCredentials() {
  const accessKeyId = `NOSA${randomBytes(8).toString("hex").toUpperCase()}`;
  const secretAccessKey = randomBytes(30).toString("base64url");
  return {
    accessKeyId,
    secretAccessKey,
    tokenPrefix: accessKeyId.slice(0, 12),
    tokenHash: sha256(secretAccessKey),
    secretEncrypted: encryptShareToken(secretAccessKey),
    /** @deprecated alias — same value as secretAccessKey */
    token: secretAccessKey,
  };
}

/** @deprecated use createApiCredentials */
export function createApiTokenSecret() {
  const creds = createApiCredentials();
  return {
    token: creds.secretAccessKey,
    tokenPrefix: creds.tokenPrefix,
    tokenHash: creds.tokenHash,
    accessKeyId: creds.accessKeyId,
    secretEncrypted: creds.secretEncrypted,
    secretAccessKey: creds.secretAccessKey,
  };
}

export type ApiTokenAuth = {
  user: User;
  scopes: ApiTokenScope[];
  tokenId: string;
};

export async function findApiTokenAuth(token: string): Promise<ApiTokenAuth | null> {
  if (!token || token.length < 16) return null;
  const tokenHash = sha256(token);
  const row = await db.apiAccessToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!row || row.revokedAt) return null;
  if (row.expiresAt && row.expiresAt <= new Date()) return null;
  if (row.user.status !== UserStatus.ACTIVE) return null;

  const stale =
    !row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 5 * 60 * 1000;
  if (stale) {
    void db.apiAccessToken
      .update({
        where: { id: row.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => undefined);
  }

  return {
    user: row.user,
    scopes: parseScopes(row.scopes),
    tokenId: row.id,
  };
}

/** @deprecated Prefer findApiTokenAuth for scope enforcement. */
export async function findUserByApiToken(token: string): Promise<User | null> {
  const auth = await findApiTokenAuth(token);
  return auth?.user ?? null;
}

export function extractBearerToken(request: Request) {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}
