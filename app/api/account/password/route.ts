import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { requireSessionApiUser } from "@/lib/auth/guards";
import { createSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { passwordChangeSchema } from "@/lib/validations";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionApiUser();
    const context = getRequestContext(request);
    const input = passwordChangeSchema.parse(await readJson<unknown>(request));

    if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw new AppError("当前密码不正确", 400, "INVALID_CURRENT_PASSWORD");
    }

    const passwordHash = await hashPassword(input.newPassword);
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, passwordChangedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "account.password.change",
          resourceType: "user",
          resourceId: user.id,
          summary: "修改账号密码并撤销旧会话",
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });

    await createSession(user.id, context);
    return Response.json({ success: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
