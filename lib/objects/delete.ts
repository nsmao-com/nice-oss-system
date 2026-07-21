import { ObjectStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { removeStoredObject } from "@/lib/storage";

type Tx = Prisma.TransactionClient;

export async function softDeleteObjectInTx(
  tx: Tx,
  input: {
    objectId: string;
    objectKey: string;
    actorUserId: string;
    ipAddress: string | null;
    userAgent: string | null;
  },
) {
  const updated = await tx.storageObject.update({
    where: { id: input.objectId },
    data: { status: ObjectStatus.DELETED, deletedAt: new Date() },
  });
  await tx.shareLink.updateMany({
    where: { objectId: input.objectId, isActive: true },
    data: { isActive: false },
  });
  await tx.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: "object.delete",
      resourceType: "object",
      resourceId: input.objectId,
      summary: `将对象 ${input.objectKey} 移入回收站`,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    },
  });
  return updated;
}

export async function permanentlyDeleteObjectInTx(
  tx: Tx,
  input: {
    objectId: string;
    objectKey: string;
    storageKey: string;
    actorUserId: string;
    ipAddress: string | null;
    userAgent: string | null;
  },
) {
  await tx.shareLink.deleteMany({ where: { objectId: input.objectId } });
  await tx.storageObject.delete({ where: { id: input.objectId } });
  await tx.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: "object.purge",
      resourceType: "object",
      resourceId: input.objectId,
      summary: `永久删除对象 ${input.objectKey}`,
      metadata: { storageKey: input.storageKey },
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    },
  });
}

export async function permanentlyDeleteObject(input: {
  objectId: string;
  objectKey: string;
  storageKey: string;
  actorUserId: string;
  ipAddress: string | null;
  userAgent: string | null;
}) {
  await db.$transaction(async (tx) => {
    await permanentlyDeleteObjectInTx(tx, input);
  });
  await removeStoredObject(input.storageKey).catch(() => undefined);
}
