import { requireSessionApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { serializeUser } from "@/lib/serializers";
import { profileUpdateSchema } from "@/lib/validations";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionApiUser();
    const context = getRequestContext(request);
    const input = profileUpdateSchema.parse(await readJson<unknown>(request));

    if (input.email) {
      const existing = await db.user.findFirst({
        where: {
          email: input.email,
          id: { not: user.id },
        },
        select: { id: true },
      });
      if (existing) {
        throw new AppError("该邮箱已被其他账号使用", 409, "EMAIL_TAKEN", {
          email: "该邮箱已被占用",
        });
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id: user.id },
        data: {
          displayName: input.displayName,
          email: input.email,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "account.profile.update",
          resourceType: "user",
          resourceId: user.id,
          summary: "更新账号资料",
          metadata: {
            displayName: input.displayName,
            email: input.email,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return next;
    });

    return Response.json({ user: serializeUser(updated) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
