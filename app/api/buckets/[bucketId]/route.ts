import { Prisma } from "@/generated/prisma/client";
import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { parseIpAllowlistInput } from "@/lib/security/ip-allowlist";
import { removeStoredObject } from "@/lib/storage";
import { bucketUpdateSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ bucketId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    const current = await requireAccessibleBucket(bucketId, user);
    const input = bucketUpdateSchema.parse(await readJson<unknown>(request));
    if (input.ipAllowlist) {
      input.ipAllowlist = parseIpAllowlistInput(input.ipAllowlist);
    }

    if (
      input.name === undefined &&
      input.description === undefined &&
      input.status === undefined &&
      input.publicRead === undefined &&
      input.versioningEnabled === undefined &&
      input.corsOrigins === undefined &&
      input.refererAllowlist === undefined &&
      input.ipAllowlist === undefined &&
      input.trashRetentionDays === undefined
    ) {
      throw new AppError("没有可更新的字段", 400, "EMPTY_UPDATE");
    }

    const bucket = await db.$transaction(async (tx) => {
      const data: Prisma.BucketUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.description !== undefined) data.description = input.description;
      if (input.status !== undefined) data.status = input.status;
      if (input.publicRead !== undefined) data.publicRead = input.publicRead;
      if (input.versioningEnabled !== undefined) data.versioningEnabled = input.versioningEnabled;
      if (input.trashRetentionDays !== undefined) data.trashRetentionDays = input.trashRetentionDays;
      if (input.corsOrigins !== undefined) {
        data.corsOrigins =
          input.corsOrigins === null ? Prisma.JsonNull : input.corsOrigins;
      }
      if (input.refererAllowlist !== undefined) {
        data.refererAllowlist =
          input.refererAllowlist === null ? Prisma.JsonNull : input.refererAllowlist;
      }
      if (input.ipAllowlist !== undefined) {
        data.ipAllowlist = input.ipAllowlist === null ? Prisma.JsonNull : input.ipAllowlist;
      }

      const updated = await tx.bucket.update({ where: { id: current.id }, data });

      if (input.status === "ARCHIVED") {
        await tx.shareLink.updateMany({
          where: { object: { bucketId: current.id }, isActive: true },
          data: { isActive: false },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action:
            input.status === "ARCHIVED"
              ? "bucket.archive"
              : input.status === "ACTIVE"
                ? "bucket.restore"
                : "bucket.update",
          resourceType: "bucket",
          resourceId: current.id,
          summary:
            input.status === "ARCHIVED"
              ? `归档存储桶 ${current.slug}`
              : input.status === "ACTIVE"
                ? `恢复存储桶 ${current.slug}`
                : `更新存储桶 ${current.slug}`,
          metadata: input,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });

      return updated;
    });

    return Response.json({ bucket });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * Permanently delete a bucket.
 * Only allowed when there are no ACTIVE objects left (empty or only soft-deleted).
 * Soft-deleted object rows + shares are cleaned up; storage blobs best-effort removed.
 */
export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    const current = await requireAccessibleBucket(bucketId, user);

    const activeCount = await db.storageObject.count({
      where: { bucketId: current.id, status: ObjectStatus.ACTIVE },
    });
    if (activeCount > 0) {
      throw new AppError(
        `存储桶内还有 ${activeCount} 个活跃对象，请先清空或删除后再删除存储桶`,
        409,
        "BUCKET_NOT_EMPTY",
      );
    }

    const leftover = await db.storageObject.findMany({
      where: { bucketId: current.id },
      select: { id: true, storageKey: true },
    });

    await db.$transaction(async (tx) => {
      if (leftover.length) {
        const objectIds = leftover.map((item) => item.id);
        await tx.shareLink.deleteMany({ where: { objectId: { in: objectIds } } });
        await tx.storageObject.deleteMany({ where: { bucketId: current.id } });
      }

      await tx.bucket.delete({ where: { id: current.id } });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "bucket.delete",
          resourceType: "bucket",
          resourceId: current.id,
          summary: `删除存储桶 ${current.slug}`,
          metadata: {
            slug: current.slug,
            name: current.name,
            cleanedObjects: leftover.length,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });

    await Promise.all(
      leftover.map((item) => removeStoredObject(item.storageKey).catch(() => undefined)),
    );

    return Response.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
