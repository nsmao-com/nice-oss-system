import { UserStatus } from "@/generated/prisma/enums";
import { verifyPassword } from "@/lib/auth/password";
import {
  assertLoginAllowed,
  loginIdentityHash,
  recordLoginAttempt,
} from "@/lib/auth/rate-limit";
import { createSession } from "@/lib/auth/session";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { serializeUser } from "@/lib/serializers";
import { loginSchema } from "@/lib/validations";

const DUMMY_PASSWORD_HASH = "$2b$12$gQY9222K.565kPqPTnhl/OOOp.8iL.7u1kRD2V2GyKz9M/1nLPYx6";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const context = getRequestContext(request);
    const input = loginSchema.parse(await readJson<unknown>(request));
    const identityHash = loginIdentityHash(input.username);

    await assertLoginAllowed(identityHash, context.ipAddress);

    const user = await db.user.findUnique({ where: { username: input.username } });
    const passwordMatches = await verifyPassword(
      input.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    const successful = Boolean(user && passwordMatches && user.status === UserStatus.ACTIVE);
    await recordLoginAttempt(identityHash, context.ipAddress, successful);

    if (!user || !passwordMatches) {
      throw new AppError("用户名或密码不正确", 401, "INVALID_CREDENTIALS");
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new AppError("账号已被停用，请联系管理员", 403, "ACCOUNT_DISABLED");
    }

    await db.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await createSession(user.id, context);
    await writeAudit({
      actorUserId: user.id,
      action: "auth.login",
      resourceType: "user",
      resourceId: user.id,
      summary: "账号登录成功",
      context,
    });

    return Response.json({ user: serializeUser({ ...user, lastLoginAt: new Date() }) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
