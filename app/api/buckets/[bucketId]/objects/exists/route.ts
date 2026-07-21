import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, readJson } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { normalizeObjectKey } from "@/lib/storage/keys";
import { z } from "zod";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketId: string }> };

const schema = z.object({
  keys: z.array(z.string().trim().min(1).max(512)).min(1).max(200),
});

/** Batch existence check before upload (avoid post-upload conflict errors). */
export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "read");
    const { bucketId } = await params;
    const bucket = await requireAccessibleBucket(bucketId, user);
    const input = schema.parse(await readJson<unknown>(request));

    const normalized = input.keys.map((key) => {
      try {
        return normalizeObjectKey(key);
      } catch {
        throw new AppError(`对象路径无效：${key}`, 400, "INVALID_OBJECT_KEY");
      }
    });

    const existing = await db.storageObject.findMany({
      where: {
        bucketId: bucket.id,
        objectKey: { in: normalized },
        status: ObjectStatus.ACTIVE,
      },
      select: { objectKey: true, id: true, sizeBytes: true, updatedAt: true },
    });

    const byKey = new Map(existing.map((row) => [row.objectKey, row]));
    return Response.json({
      versioningEnabled: bucket.versioningEnabled,
      results: normalized.map((objectKey) => {
        const hit = byKey.get(objectKey);
        return {
          objectKey,
          exists: Boolean(hit),
          objectId: hit?.id ?? null,
          sizeBytes: hit ? hit.sizeBytes.toString() : null,
          updatedAt: hit?.updatedAt.toISOString() ?? null,
        };
      }),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
