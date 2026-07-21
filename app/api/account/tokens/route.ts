import { createApiCredentials, parseScopes } from "@/lib/api-tokens";
import { requireSessionApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { apiTokenCreateSchema } from "@/lib/validations";

export async function GET(request: Request) {
  try {
    const user = await requireSessionApiUser(request);
    const tokens = await db.apiAccessToken.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        accessKeyId: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    return Response.json({
      tokens: tokens.map((token) => ({
        ...token,
        scopes: parseScopes(token.scopes),
        secret: undefined,
      })),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionApiUser(request);
    const context = getRequestContext(request);
    const input = apiTokenCreateSchema.parse(await readJson<unknown>(request));
    const secret = createApiCredentials();
    const expiresAt =
      input.expiresInDays == null
        ? null
        : new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);

    const token = await db.$transaction(async (tx) => {
      const created = await tx.apiAccessToken.create({
        data: {
          userId: user.id,
          name: input.name,
          tokenPrefix: secret.tokenPrefix,
          accessKeyId: secret.accessKeyId,
          tokenHash: secret.tokenHash,
          secretEncrypted: secret.secretEncrypted,
          scopes: input.scopes,
          expiresAt,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "api_token.create",
          resourceType: "api_token",
          resourceId: created.id,
          summary: `创建 API Token：${created.name}`,
          metadata: { scopes: input.scopes, expiresAt, accessKeyId: secret.accessKeyId },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return created;
    });

    return Response.json(
      {
        token: {
          id: token.id,
          name: token.name,
          tokenPrefix: token.tokenPrefix,
          accessKeyId: secret.accessKeyId,
          scopes: parseScopes(token.scopes),
          expiresAt: token.expiresAt,
          createdAt: token.createdAt,
          secret: secret.secretAccessKey,
          secretAccessKey: secret.secretAccessKey,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
