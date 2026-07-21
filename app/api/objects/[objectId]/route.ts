import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import {
  permanentlyDeleteObject,
  softDeleteObjectInTx,
} from "@/lib/objects/delete";
import { requireAccessibleObject } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { objectRenameSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ objectId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { objectId } = await params;
    const current = await requireAccessibleObject(objectId, user);
    const input = objectRenameSchema.parse(await readJson<unknown>(request));
    const objectKey = normalizeObjectKey(input.objectKey);

    const collision = await db.storageObject.findFirst({
      where: { bucketId: current.bucketId, objectKey, id: { not: current.id } },
      select: { id: true },
    });
    if (collision) throw new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS");

    const object = await db.$transaction(async (tx) => {
      const updated = await tx.storageObject.update({
        where: { id: current.id },
        data: { objectKey, originalName: objectNameFromKey(objectKey) },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "object.rename",
          resourceType: "object",
          resourceId: current.id,
          summary: `重命名对象为 ${objectKey}`,
          metadata: { previousKey: current.objectKey, objectKey },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return updated;
    });

    return Response.json({ object: serializeObject(object) });
  } catch (error) {
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("相同路径的对象已经存在", 409, "OBJECT_KEY_EXISTS"));
    }
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { objectId } = await params;

    const url = new URL(request.url);
    let permanent = url.searchParams.get("permanent") === "1";

    // Optional JSON body: { permanent?: boolean }. Empty body is allowed.
    const rawBody = await request.text();
    if (rawBody.trim()) {
      try {
        const body = JSON.parse(rawBody) as { permanent?: boolean };
        if (body.permanent === true) permanent = true;
      } catch {
        throw new AppError("请求内容不是有效的 JSON", 400, "INVALID_JSON");
      }
    }

    // Allow deleting already-trashed objects only when purging permanently.
    const current = await requireAccessibleObject(objectId, user, permanent);

    if (permanent) {
      if (current.status !== ObjectStatus.DELETED && current.status !== ObjectStatus.ACTIVE) {
        throw new AppError("对象状态不可删除", 409, "OBJECT_INVALID_STATUS");
      }
      await permanentlyDeleteObject({
        objectId: current.id,
        objectKey: current.objectKey,
        storageKey: current.storageKey,
        actorUserId: user.id,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
      return Response.json({ ok: true, permanent: true });
    }

    if (current.status !== ObjectStatus.ACTIVE) {
      throw new AppError("对象不在活跃状态", 409, "OBJECT_NOT_ACTIVE");
    }

    const object = await db.$transaction(async (tx) =>
      softDeleteObjectInTx(tx, {
        objectId: current.id,
        objectKey: current.objectKey,
        actorUserId: user.id,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      }),
    );

    return Response.json({ object: serializeObject(object), permanent: false });
  } catch (error) {
    return toErrorResponse(error);
  }
}
