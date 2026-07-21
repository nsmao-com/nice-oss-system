import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { permanentlyDeleteObject } from "@/lib/objects/delete";
import { z } from "zod";

const purgeSchema = z.object({
  objectIds: z.array(z.string().uuid()).max(500).optional(),
  all: z.boolean().optional(),
});

/** Permanently purge soft-deleted objects (recycle bin). */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const input = purgeSchema.parse(await readJson<unknown>(request));

    if (!input.all && (!input.objectIds || input.objectIds.length === 0)) {
      throw new AppError("请选择要清空的对象", 400, "OBJECT_IDS_REQUIRED");
    }

    const where = {
      status: ObjectStatus.DELETED,
      ...(user.role === UserRole.ADMIN ? {} : { bucket: { ownerId: user.id } }),
      ...(input.all ? {} : { id: { in: input.objectIds } }),
    };

    const targets = await db.storageObject.findMany({
      where,
      select: {
        id: true,
        objectKey: true,
        storageKey: true,
      },
      take: 500,
    });

    for (const item of targets) {
      await permanentlyDeleteObject({
        objectId: item.id,
        objectKey: item.objectKey,
        storageKey: item.storageKey,
        actorUserId: user.id,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
    }

    return Response.json({ ok: true, purged: targets.length });
  } catch (error) {
    return toErrorResponse(error);
  }
}
