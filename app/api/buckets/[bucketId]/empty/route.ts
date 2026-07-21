import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";

type RouteContext = { params: Promise<{ bucketId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    const bucket = await requireAccessibleBucket(bucketId, user);

    const active = await db.storageObject.count({
      where: { bucketId: bucket.id, status: ObjectStatus.ACTIVE },
    });
    if (active === 0) {
      throw new AppError("存储桶已经是空的", 409, "BUCKET_ALREADY_EMPTY");
    }

    const result = await db.$transaction(async (tx) => {
      const updated = await tx.storageObject.updateMany({
        where: { bucketId: bucket.id, status: ObjectStatus.ACTIVE },
        data: { status: ObjectStatus.DELETED, deletedAt: new Date() },
      });
      await tx.shareLink.updateMany({
        where: { object: { bucketId: bucket.id }, isActive: true },
        data: { isActive: false },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "bucket.empty",
          resourceType: "bucket",
          resourceId: bucket.id,
          summary: `清空存储桶 ${bucket.slug}`,
          metadata: { deletedObjects: updated.count },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return updated.count;
    });

    return Response.json({ deleted: result });
  } catch (error) {
    return toErrorResponse(error);
  }
}
