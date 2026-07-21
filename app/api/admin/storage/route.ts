import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiAdmin } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { purgeExpiredTrash } from "@/lib/lifecycle";
import {
  describeStorageLocation,
  getStorageBackend,
  toPublicStorageBackend,
} from "@/lib/storage/backend-config";
import { getSystemPolicy } from "@/lib/system-policy";
import { env } from "@/lib/env";
import { formatBytes } from "@/lib/format";

export async function GET(request: Request) {
  try {
    await requireApiAdmin(request);
    const [policy, backend] = await Promise.all([getSystemPolicy(), getStorageBackend()]);
    const location = describeStorageLocation(backend);

    // Do NOT auto-purge here — background deletes compete for the same DB pool
    // and were a primary cause of pool acquire timeouts under admin browsing.

    const [bucketCount, objectStats, shareCount, activeUsers] = await Promise.all([
      db.bucket.count(),
      db.storageObject.aggregate({
        where: { status: ObjectStatus.ACTIVE },
        _sum: { sizeBytes: true },
        _count: { _all: true },
      }),
      db.shareLink.count({ where: { isActive: true } }),
      db.user.count({ where: { status: "ACTIVE" } }),
    ]);

    return Response.json({
      storageRoot: env.storageRoot,
      storageBackend: toPublicStorageBackend(backend),
      storageLocation: location,
      dbName: env.dbName,
      policy: {
        maxUploadBytes: policy.maxUploadBytes,
        trashRetentionDays: policy.trashRetentionDays,
        multipartThresholdBytes: policy.multipartThresholdBytes,
        multipartPartSizeBytes: policy.multipartPartSizeBytes,
      },
      totals: {
        buckets: bucketCount,
        activeObjects: objectStats._count._all,
        activeBytes: (objectStats._sum.sizeBytes ?? BigInt(0)).toString(),
        activeBytesFormatted: formatBytes(objectStats._sum.sizeBytes ?? BigInt(0)),
        activeShares: shareCount,
        activeUsers,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireApiAdmin(request);
    getRequestContext(request);
    const result = await purgeExpiredTrash({ force: true });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return toErrorResponse(error);
  }
}
