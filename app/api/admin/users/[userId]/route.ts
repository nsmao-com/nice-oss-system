import { UserRole, UserStatus } from "@/generated/prisma/enums";
import { requireApiAdmin } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { serializeUser } from "@/lib/serializers";
import { adminUserUpdateSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiAdmin();
    const context = getRequestContext(request);
    const { userId } = await params;
    const input = adminUserUpdateSchema.parse(await readJson<unknown>(request));
    const target = await db.user.findUnique({ where: { id: userId } });

    if (!target) throw new AppError("账号不存在", 404, "USER_NOT_FOUND");
    if (
      target.id === admin.id &&
      (input.role === UserRole.USER || input.status === UserStatus.DISABLED)
    ) {
      throw new AppError("不能停用或降级当前登录的管理员", 409, "SELF_ADMIN_PROTECTION");
    }

    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    const user = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' FOR UPDATE`;

      const removesActiveAdmin =
        target.role === UserRole.ADMIN &&
        target.status === UserStatus.ACTIVE &&
        (input.role === UserRole.USER || input.status === UserStatus.DISABLED);
      if (removesActiveAdmin) {
        const activeAdmins = await tx.user.count({
          where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
        });
        if (activeAdmins <= 1) {
          throw new AppError("系统至少需要保留一个启用的管理员", 409, "LAST_ADMIN_PROTECTION");
        }
      }

      const updated = await tx.user.update({
        where: { id: target.id },
        data: {
          displayName: input.displayName,
          email: input.email,
          role: input.role,
          status: input.status,
          storageQuotaBytes:
            input.storageQuotaBytes === undefined ? undefined : BigInt(input.storageQuotaBytes),
          passwordHash,
          passwordChangedAt: passwordHash ? new Date() : undefined,
        },
      });

      if (passwordHash || input.status === UserStatus.DISABLED) {
        await tx.session.deleteMany({ where: { userId: target.id } });
      }
      if (input.status === UserStatus.DISABLED) {
        await tx.shareLink.updateMany({
          where: { object: { bucket: { ownerId: target.id } } },
          data: { isActive: false },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: admin.id,
          action: "admin.user.update",
          resourceType: "user",
          resourceId: target.id,
          summary: `更新账号 ${target.username}`,
          metadata: {
            displayNameChanged: input.displayName !== undefined,
            emailChanged: input.email !== undefined,
            role: input.role ?? target.role,
            status: input.status ?? target.status,
            quotaChanged: input.storageQuotaBytes !== undefined,
            passwordReset: Boolean(passwordHash),
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });

      return updated;
    });

    return Response.json({ user: serializeUser(user) });
  } catch (error) {
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("邮箱已被其他账号使用", 409, "IDENTITY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
