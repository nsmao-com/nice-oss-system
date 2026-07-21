import type { User } from "@/generated/prisma/client";
import { UserStatus } from "@/generated/prisma/enums";
import {
  type ApiTokenScope,
  findApiTokenAuth,
  hasApiTokenScopes,
  parseScopes,
} from "@/lib/api-tokens";
import { db } from "@/lib/db";
import { AppError } from "@/lib/http/errors";
import { decryptShareToken } from "@/lib/security/crypto";
import { parseAuthorizationHeader, sha256Hex, verifyAwsSigV4 } from "@/lib/s3/sigv4";

export type S3Auth = {
  user: User;
  scopes: ApiTokenScope[];
  tokenId: string;
  accessKeyId: string | null;
  mode: "sigv4" | "bearer";
};

async function touchToken(tokenId: string) {
  void db.apiAccessToken
    .update({
      where: { id: tokenId },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => undefined);
}

export async function authenticateS3Request(
  request: Request,
  required: ApiTokenScope | ApiTokenScope[],
): Promise<S3Auth> {
  const requiredScopes = Array.isArray(required) ? required : [required];
  const authHeader = request.headers.get("authorization");

  if (authHeader?.startsWith("AWS4-HMAC-SHA256 ")) {
    const parsed = parseAuthorizationHeader(authHeader);
    if (!parsed) throw new AppError("S3 签名无效", 403, "S3_SIGNATURE_INVALID");

    const row = await db.apiAccessToken.findUnique({
      where: { accessKeyId: parsed.accessKeyId },
      include: { user: true },
    });
    if (!row || row.revokedAt || !row.secretEncrypted) {
      throw new AppError("Access Key 无效或已失效", 403, "S3_ACCESS_DENIED");
    }
    if (row.expiresAt && row.expiresAt <= new Date()) {
      throw new AppError("Access Key 已过期", 403, "S3_ACCESS_DENIED");
    }
    if (row.user.status !== UserStatus.ACTIVE) {
      throw new AppError("账号已停用", 403, "S3_ACCESS_DENIED");
    }

    const scopes = parseScopes(row.scopes);
    if (!hasApiTokenScopes(scopes, requiredScopes)) {
      throw new AppError("Access Key 权限不足", 403, "S3_ACCESS_DENIED");
    }

    const secretAccessKey = decryptShareToken(row.secretEncrypted);
    const amzDate = request.headers.get("x-amz-date") || "";
    const bodySha256 =
      request.headers.get("x-amz-content-sha256") ||
      (request.method === "GET" || request.method === "HEAD"
        ? sha256Hex("")
        : "UNSIGNED-PAYLOAD");

    const url = new URL(request.url);
    const ok = verifyAwsSigV4({
      method: request.method,
      url,
      headers: request.headers,
      bodySha256,
      secretAccessKey,
      accessKeyId: parsed.accessKeyId,
      amzDate,
      dateStamp: parsed.dateStamp,
      region: parsed.region,
      signedHeaders: parsed.signedHeaders,
      signature: parsed.signature,
    });
    if (!ok) throw new AppError("S3 签名校验失败", 403, "S3_SIGNATURE_MISMATCH");

    await touchToken(row.id);
    return {
      user: row.user,
      scopes,
      tokenId: row.id,
      accessKeyId: row.accessKeyId,
      mode: "sigv4",
    };
  }

  const bearer = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) throw new AppError("缺少 S3 凭证", 401, "S3_UNAUTHORIZED");

  const tokenAuth = await findApiTokenAuth(bearer);
  if (!tokenAuth) throw new AppError("API Token 无效或已失效", 401, "INVALID_API_TOKEN");
  if (!hasApiTokenScopes(tokenAuth.scopes, requiredScopes)) {
    throw new AppError("API Token 权限不足", 403, "API_TOKEN_SCOPE_DENIED");
  }

  return {
    user: tokenAuth.user,
    scopes: tokenAuth.scopes,
    tokenId: tokenAuth.tokenId,
    accessKeyId: null,
    mode: "bearer",
  };
}

export function wantsS3Xml(request: Request) {
  const auth = request.headers.get("authorization") || "";
  if (auth.startsWith("AWS4-HMAC-SHA256 ")) return true;
  const accept = request.headers.get("accept") || "";
  if (accept.includes("application/xml") || accept.includes("text/xml")) return true;
  const url = new URL(request.url);
  return url.searchParams.has("list-type") || url.searchParams.has("uploads");
}
