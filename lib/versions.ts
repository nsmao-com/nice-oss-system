import type { StorageObject, User } from "@/generated/prisma/client";
import type { Prisma } from "@/generated/prisma/client";

import { ObjectStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { AppError } from "@/lib/http/errors";
import type { RequestContext } from "@/lib/http/request";
import { requireAccessibleObject } from "@/lib/permissions";

type Tx = Prisma.TransactionClient;

export async function snapshotCurrentVersion(
  tx: Tx,
  object: Pick<
    StorageObject,
    "id" | "storageKey" | "sizeBytes" | "mimeType" | "checksumSha256" | "etag"
  >,
  userId: string,
) {
  const latest = await tx.objectVersion.findFirst({
    where: { objectId: object.id },
    orderBy: { versionNumber: "desc" },
    select: { versionNumber: true },
  });

  const versionNumber = (latest?.versionNumber ?? 0) + 1;

  await tx.objectVersion.create({
    data: {
      objectId: object.id,
      versionNumber,
      storageKey: object.storageKey,
      sizeBytes: object.sizeBytes,
      mimeType: object.mimeType,
      checksumSha256: object.checksumSha256,
      etag: object.etag,
      createdById: userId,
    },
  });
}

export async function listObjectVersionsForObject(objectId: string) {
  return db.objectVersion.findMany({
    where: { objectId },
    orderBy: { versionNumber: "desc" },
    select: {
      id: true,
      versionNumber: true,
      sizeBytes: true,
      mimeType: true,
      checksumSha256: true,
      etag: true,
      createdAt: true,
      createdBy: { select: { displayName: true, username: true } },
    },
  });
}

export async function restoreObjectVersion(
  objectId: string,
  versionId: string,
  user: User,
  context: RequestContext,
) {
  const current = await requireAccessibleObject(objectId, user);
  if (current.status !== ObjectStatus.ACTIVE) {
    throw new AppError("只能恢复活跃对象的版本", 409, "OBJECT_NOT_ACTIVE");
  }

  const version = await db.objectVersion.findFirst({
    where: { id: versionId, objectId: current.id },
  });
  if (!version) {
    throw new AppError("版本不存在", 404, "VERSION_NOT_FOUND");
  }

  const bucket = await db.bucket.findUnique({
    where: { id: current.bucketId },
    select: { versioningEnabled: true, slug: true },
  });
  if (!bucket) throw new AppError("存储桶不存在", 404, "BUCKET_NOT_FOUND");

  const object = await db.$transaction(async (tx) => {
    if (bucket.versioningEnabled) {
      await snapshotCurrentVersion(tx, current, user.id);
    }

    const updated = await tx.storageObject.update({
      where: { id: current.id },
      data: {
        storageKey: version.storageKey,
        sizeBytes: version.sizeBytes,
        mimeType: version.mimeType,
        checksumSha256: version.checksumSha256,
        etag: version.etag,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "object.version.restore",
        resourceType: "object",
        resourceId: current.id,
        summary: `恢复对象版本 v${version.versionNumber}`,
        metadata: { versionId: version.id, versionNumber: version.versionNumber },
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    return updated;
  });

  return object;
}
