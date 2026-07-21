import { requireSessionApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";

type RouteContext = { params: Promise<{ tokenId: string }> };

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionApiUser(request);
    const context = getRequestContext(request);
    const { tokenId } = await params;

    const existing = await db.apiAccessToken.findFirst({
      where: { id: tokenId, userId: user.id },
    });
    if (!existing) throw new AppError("Token 不存在", 404, "TOKEN_NOT_FOUND");
    if (existing.revokedAt) throw new AppError("Token 已撤销", 409, "TOKEN_ALREADY_REVOKED");

    await db.$transaction(async (tx) => {
      await tx.apiAccessToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "api_token.revoke",
          resourceType: "api_token",
          resourceId: existing.id,
          summary: `撤销 API Token：${existing.name}`,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });

    return Response.json({ success: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
