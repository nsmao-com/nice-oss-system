import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { getSystemPolicy } from "@/lib/system-policy";
import { bucketCreateSchema } from "@/lib/validations";

export async function GET(request: Request) {
  try {
    const user = await requireApiUser(request, "read");
    const buckets = await db.bucket.findMany({
      where: user.role === UserRole.ADMIN ? {} : { ownerId: user.id },
      include: { owner: { select: { id: true, displayName: true, username: true } } },
      orderBy: { createdAt: "desc" },
    });
    const usage = buckets.length
      ? await db.storageObject.groupBy({
          by: ["bucketId"],
          where: { bucketId: { in: buckets.map((bucket) => bucket.id) }, status: ObjectStatus.ACTIVE },
          _sum: { sizeBytes: true },
          _count: { _all: true },
        })
      : [];
    const usageByBucket = new Map(usage.map((item) => [item.bucketId, item]));

    return Response.json({
      buckets: buckets.map((bucket) => ({
        ...bucket,
        objectCount: usageByBucket.get(bucket.id)?._count._all ?? 0,
        sizeBytes: (usageByBucket.get(bucket.id)?._sum.sizeBytes ?? BigInt(0)).toString(),
      })),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const policy = await getSystemPolicy();
    const input = bucketCreateSchema.parse(await readJson<unknown>(request));

    if (policy.maintenanceMode) {
      throw new AppError(policy.maintenanceMessage || "系统维护中，请稍后再试。", 503, "MAINTENANCE_MODE");
    }

    if (user.role !== UserRole.ADMIN) {
      const bucketCount = await db.bucket.count({ where: { ownerId: user.id } });
      if (bucketCount >= policy.maxBucketsPerUser) {
        throw new AppError(`每个账号最多创建 ${policy.maxBucketsPerUser} 个存储桶`, 413, "BUCKET_LIMIT");
      }
    }

    const bucket = await db.bucket.create({
      data: {
        ownerId: user.id,
        name: input.name,
        slug: input.slug,
        description: input.description,
      },
    });
    await writeAudit({
      actorUserId: user.id,
      action: "bucket.create",
      resourceType: "bucket",
      resourceId: bucket.id,
      summary: `创建存储桶 ${bucket.slug}`,
      context,
    });

    return Response.json({ bucket }, { status: 201 });
  } catch (error) {
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("存储桶标识已被使用", 409, "BUCKET_SLUG_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
