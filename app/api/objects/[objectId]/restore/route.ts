import { BucketStatus, ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { requireAccessibleObject } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";

type RouteContext = { params: Promise<{ objectId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { objectId } = await params;
    const current = await requireAccessibleObject(objectId, user, true);

    if (current.status !== ObjectStatus.DELETED) {
      throw new AppError("对象不在回收站中", 409, "OBJECT_NOT_DELETED");
    }
    if (current.bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("请先恢复所属存储桶", 409, "BUCKET_ARCHIVED");
    }

    const object = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${current.bucket.ownerId} FOR UPDATE`;
      const [owner, usage] = await Promise.all([
        tx.user.findUnique({ where: { id: current.bucket.ownerId } }),
        tx.storageObject.aggregate({
          where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: current.bucket.ownerId } },
          _sum: { sizeBytes: true },
        }),
      ]);

      if (!owner || (usage._sum.sizeBytes ?? BigInt(0)) + current.sizeBytes > owner.storageQuotaBytes) {
        throw new AppError("恢复对象会超过账号存储配额", 413, "STORAGE_QUOTA_EXCEEDED");
      }

      const restored = await tx.storageObject.update({
        where: { id: current.id },
        data: { status: ObjectStatus.ACTIVE, deletedAt: null },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "object.restore",
          resourceType: "object",
          resourceId: current.id,
          summary: `从回收站恢复对象 ${current.objectKey}`,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return restored;
    });

    return Response.json({ object: serializeObject(object) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
