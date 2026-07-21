import type { User } from "@/generated/prisma/client";
import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { AppError } from "@/lib/http/errors";

export async function requireAccessibleBucket(bucketId: string, user: User) {
  const bucket = await db.bucket.findFirst({
    where: {
      id: bucketId,
      ...(user.role === UserRole.ADMIN ? {} : { ownerId: user.id }),
    },
    include: { owner: true },
  });

  if (!bucket) throw new AppError("存储桶不存在", 404, "BUCKET_NOT_FOUND");
  return bucket;
}

export async function requireAccessibleObject(objectId: string, user: User, includeDeleted = false) {
  const object = await db.storageObject.findFirst({
    where: {
      id: objectId,
      ...(includeDeleted ? {} : { status: ObjectStatus.ACTIVE }),
      ...(user.role === UserRole.ADMIN ? {} : { bucket: { ownerId: user.id } }),
    },
    include: { bucket: { include: { owner: true } } },
  });

  if (!object) throw new AppError("对象不存在", 404, "OBJECT_NOT_FOUND");
  return object;
}

export async function requireAccessibleShare(shareId: string, user: User) {
  const share = await db.shareLink.findFirst({
    where: {
      id: shareId,
      ...(user.role === UserRole.ADMIN
        ? {}
        : {
            OR: [
              { object: { bucket: { ownerId: user.id } } },
              { bucket: { ownerId: user.id } },
            ],
          }),
    },
    include: { object: { include: { bucket: true } }, bucket: true },
  });

  if (!share) throw new AppError("分享链接不存在", 404, "SHARE_NOT_FOUND");
  return share;
}
