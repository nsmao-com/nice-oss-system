import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleObject } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { copyStoredObject, createStorageKey, removeStoredObject } from "@/lib/storage";
import { objectCopySchema } from "@/lib/validations";
import { dispatchWebhook } from "@/lib/webhooks";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ objectId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  let createdStorageKey: string | null = null;

  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { objectId } = await params;
    const source = await requireAccessibleObject(objectId, user);
    if (source.status !== ObjectStatus.ACTIVE) {
      throw new AppError("只能复制活跃对象", 409, "OBJECT_NOT_ACTIVE");
    }

    const input = objectCopySchema.parse(await readJson<unknown>(request));
    const objectKey = normalizeObjectKey(input.objectKey);
    if (objectKey === source.objectKey) {
      throw new AppError("目标路径不能与源路径相同", 400, "OBJECT_KEY_SAME");
    }

    const collision = await db.storageObject.findFirst({
      where: { bucketId: source.bucketId, objectKey, status: ObjectStatus.ACTIVE },
      select: { id: true },
    });
    if (collision) throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");

    const storageKey = createStorageKey(source.bucketId);
    createdStorageKey = storageKey;
    await copyStoredObject(source.storageKey, storageKey);

    const object = await db.$transaction(async (tx) => {
      const created = await tx.storageObject.create({
        data: {
          bucketId: source.bucketId,
          uploadedById: user.id,
          objectKey,
          originalName: objectNameFromKey(objectKey),
          storageKey,
          sizeBytes: source.sizeBytes,
          mimeType: source.mimeType,
          checksumSha256: source.checksumSha256,
          etag: source.etag,
          metadata: source.metadata ?? undefined,
          status: ObjectStatus.ACTIVE,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "object.copy",
          resourceType: "object",
          resourceId: created.id,
          summary: `复制对象 ${source.objectKey} → ${objectKey}`,
          metadata: { sourceObjectId: source.id, sourceKey: source.objectKey, objectKey },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return created;
    });

    createdStorageKey = null;
    void dispatchWebhook(user.id, "object.upload", {
      objectId: object.id,
      objectKey: object.objectKey,
      sourceObjectId: source.id,
      action: "copy",
    });

    return Response.json({ object: serializeObject(object) }, { status: 201 });
  } catch (error) {
    if (createdStorageKey) {
      await removeStoredObject(createdStorageKey).catch(() => undefined);
    }
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
