import { redirect } from "next/navigation";

import type { User } from "@/generated/prisma/client";
import { UserRole } from "@/generated/prisma/enums";
import {
  type ApiTokenScope,
  extractBearerToken,
  findApiTokenAuth,
  hasApiTokenScopes,
} from "@/lib/api-tokens";
import { getCurrentUser } from "@/lib/auth/session";
import { AppError } from "@/lib/http/errors";

export type ApiAuth = {
  user: User;
  via: "session" | "token";
  scopes: ApiTokenScope[] | null;
  tokenId: string | null;
};

function normalizeRequiredScopes(scope?: ApiTokenScope | ApiTokenScope[]) {
  if (!scope) return [] as ApiTokenScope[];
  return Array.isArray(scope) ? scope : [scope];
}

export async function resolveApiAuth(request?: Request): Promise<ApiAuth> {
  if (request) {
    const bearer = extractBearerToken(request);
    if (bearer) {
      const tokenAuth = await findApiTokenAuth(bearer);
      if (!tokenAuth) throw new AppError("API Token 无效或已失效", 401, "INVALID_API_TOKEN");
      return {
        user: tokenAuth.user,
        via: "token",
        scopes: tokenAuth.scopes,
        tokenId: tokenAuth.tokenId,
      };
    }
  }

  const user = await getCurrentUser();
  if (!user) throw new AppError("请先登录", 401, "UNAUTHORIZED");
  return { user, via: "session", scopes: null, tokenId: null };
}

export function assertApiScopes(auth: ApiAuth, scope?: ApiTokenScope | ApiTokenScope[]) {
  const required = normalizeRequiredScopes(scope);
  if (!required.length) return;
  if (auth.via === "session") return;
  if (!hasApiTokenScopes(auth.scopes ?? [], required)) {
    throw new AppError(
      `当前 API Token 缺少权限：${required.join(", ")}`,
      403,
      "API_TOKEN_SCOPE_DENIED",
    );
  }
}

export async function requireApiUser(
  request?: Request,
  scope?: ApiTokenScope | ApiTokenScope[],
): Promise<User> {
  const auth = await resolveApiAuth(request);
  assertApiScopes(auth, scope);
  return auth.user;
}

/** Sensitive account operations must use browser session, not API tokens. */
export async function requireSessionApiUser(request?: Request): Promise<User> {
  if (request && extractBearerToken(request)) {
    throw new AppError("该操作需要浏览器会话，不能使用 API Token", 403, "SESSION_REQUIRED");
  }
  return requireApiUser(request);
}

export async function requirePageUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requirePageAdmin() {
  const user = await requirePageUser();
  if (user.role !== UserRole.ADMIN) redirect("/");
  return user;
}

export async function requireApiAdmin(request?: Request) {
  const auth = await resolveApiAuth(request);
  if (auth.user.role !== UserRole.ADMIN) {
    throw new AppError("当前账号没有管理员权限", 403, "FORBIDDEN");
  }
  assertApiScopes(auth, "write");
  return auth.user;
}
