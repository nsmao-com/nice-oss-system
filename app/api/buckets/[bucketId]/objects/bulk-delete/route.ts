import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { bulkObjectIdsSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ bucketId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    const bucket = await requireAccessibleBucket(bucketId, user);
    const input = bulkObjectIdsSchema.parse(await readJson<unknown>(request));

    const objects = await db.storageObject.findMany({
      where: {
        id: { in: input.objectIds },
        bucketId: bucket.id,
        status: ObjectStatus.ACTIVE,
      },
      select: { id: true, objectKey: true },
    });

    if (!objects.length) {
      throw new AppError("没有可删除的对象", 404, "OBJECTS_NOT_FOUND");
    }

    const ids = objects.map((item) => item.id);
    await db.$transaction(async (tx) => {
      await tx.storageObject.updateMany({
        where: { id: { in: ids } },
        data: { status: ObjectStatus.DELETED, deletedAt: new Date() },
      });
      await tx.shareLink.updateMany({
        where: { objectId: { in: ids } },
        data: { isActive: false },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "object.bulk_delete",
          resourceType: "bucket",
          resourceId: bucket.id,
          summary: `批量删除 ${ids.length} 个对象`,
          metadata: { objectIds: ids, count: ids.length },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });

    return Response.json({ deleted: ids.length, objectIds: ids });
  } catch (error) {
    return toErrorResponse(error);
  }
}
