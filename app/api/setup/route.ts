import { UserRole, UserStatus } from "@/generated/prisma/enums";
import { createSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { serializeUser } from "@/lib/serializers";
import { defaultSystemPolicy, SYSTEM_POLICY_KEY } from "@/lib/system-policy";
import { setupSchema } from "@/lib/validations";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const context = getRequestContext(request);
    const input = setupSchema.parse(await readJson<unknown>(request));
    const passwordHash = await hashPassword(input.password);
    const policy = defaultSystemPolicy();

    const user = await db.$transaction(async (tx) => {
      const [installation, userCount] = await Promise.all([
        tx.systemSetting.findUnique({ where: { settingKey: "installation" } }),
        tx.user.count(),
      ]);

      if (installation || userCount > 0) {
        throw new AppError("系统已经完成初始化", 409, "ALREADY_INSTALLED");
      }

      const created = await tx.user.create({
        data: {
          username: input.username,
          displayName: input.displayName,
          email: input.email,
          passwordHash,
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
          storageQuotaBytes: BigInt(policy.defaultUserQuotaBytes),
        },
      });

      await tx.systemSetting.create({
        data: {
          settingKey: "installation",
          value: { initializedAt: new Date().toISOString(), version: 1 },
          updatedById: created.id,
        },
      });

      await tx.systemSetting.create({
        data: {
          settingKey: SYSTEM_POLICY_KEY,
          value: policy,
          updatedById: created.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: created.id,
          action: "installation.initialize",
          resourceType: "system",
          resourceId: "installation",
          summary: "完成系统初始化并创建首个管理员",
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });

      return created;
    });

    await createSession(user.id, context);
    return Response.json({ user: serializeUser(user) }, { status: 201 });
  } catch (error) {
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("用户名或邮箱已被使用", 409, "IDENTITY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
