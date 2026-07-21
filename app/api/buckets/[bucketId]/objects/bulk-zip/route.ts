import JSZip from "jszip";

import { ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { readStoredBuffer } from "@/lib/storage";
import { bulkZipDownloadSchema } from "@/lib/validations";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketId: string }> };

const MAX_TOTAL_BYTES = 500 * 1024 * 1024;

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "read");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    await requireAccessibleBucket(bucketId, user);

    const input = bulkZipDownloadSchema.parse(await readJson<unknown>(request));
    const objects = await db.storageObject.findMany({
      where: {
        bucketId,
        id: { in: input.objectIds },
        status: ObjectStatus.ACTIVE,
      },
      select: {
        id: true,
        objectKey: true,
        originalName: true,
        storageKey: true,
        sizeBytes: true,
      },
    });

    if (!objects.length) {
      throw new AppError("没有可打包的对象", 404, "OBJECTS_NOT_FOUND");
    }

    const total = objects.reduce((sum, item) => sum + Number(item.sizeBytes), 0);
    if (total > MAX_TOTAL_BYTES) {
      throw new AppError("所选文件合计超过 500 MB，请减少选择后重试", 413, "ZIP_TOO_LARGE");
    }

    const zip = new JSZip();
    const usedNames = new Set<string>();
    for (const object of objects) {
      let name = object.objectKey.replace(/^\/+/, "") || object.originalName;
      if (usedNames.has(name)) {
        name = `${object.id.slice(0, 8)}_${name}`;
      }
      usedNames.add(name);
      const buffer = await readStoredBuffer(object.storageKey);
      zip.file(name, buffer);
    }

    const archive = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    await db.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "objects.bulk_zip",
        resourceType: "bucket",
        resourceId: bucketId,
        summary: `打包下载 ${objects.length} 个对象`,
        metadata: { objectIds: objects.map((item) => item.id), totalBytes: total },
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    const fileName = `nice-oss-${bucketId.slice(0, 8)}-${Date.now()}.zip`;
    return new Response(new Uint8Array(archive), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(archive.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
