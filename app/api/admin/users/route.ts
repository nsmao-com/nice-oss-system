import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiAdmin } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { serializeUser } from "@/lib/serializers";
import { getSystemPolicy } from "@/lib/system-policy";
import { adminUserCreateSchema } from "@/lib/validations";

export async function GET() {
  try {
    await requireApiAdmin();
    const users = await db.user.findMany({ orderBy: { createdAt: "desc" } });
    const rows = await Promise.all(
      users.map(async (user) => {
        const usage = await db.storageObject.aggregate({
          where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: user.id } },
          _sum: { sizeBytes: true },
          _count: { _all: true },
        });
        return {
          ...serializeUser(user),
          usedBytes: (usage._sum.sizeBytes ?? BigInt(0)).toString(),
          objectCount: usage._count._all,
        };
      }),
    );

    return Response.json({ users: rows });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiAdmin();
    const context = getRequestContext(request);
    const policy = await getSystemPolicy();
    const input = adminUserCreateSchema.parse(await readJson<unknown>(request));
    const passwordHash = await hashPassword(input.password);
    const storageQuotaBytes =
      input.storageQuotaBytes === undefined
        ? policy.defaultUserQuotaBytes
        : input.storageQuotaBytes;

    const user = await db.user.create({
      data: {
        username: input.username,
        displayName: input.displayName,
        email: input.email,
        passwordHash,
        role: input.role,
        storageQuotaBytes: BigInt(storageQuotaBytes),
      },
    });
    await writeAudit({
      actorUserId: admin.id,
      action: "admin.user.create",
      resourceType: "user",
      resourceId: user.id,
      summary: `创建账号 ${user.username}`,
      metadata: { role: user.role, storageQuotaBytes: user.storageQuotaBytes.toString() },
      context,
    });

    return Response.json({ user: serializeUser(user) }, { status: 201 });
  } catch (error) {
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("用户名或邮箱已被使用", 409, "IDENTITY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
