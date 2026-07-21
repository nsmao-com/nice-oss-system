import { DownloadResult, DownloadType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { requireApiUser } from "@/lib/auth/guards";
import { logDownloadEvent, shouldCountDownloadRequest } from "@/lib/download-log";
import { createDownloadResponse } from "@/lib/http/download";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { getRequestContext } from "@/lib/http/request";
import { requireAccessibleObject } from "@/lib/permissions";
import { verifyObjectPresign } from "@/lib/security/presign";
import { readStoredObject } from "@/lib/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ objectId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const context = getRequestContext(request);
    const { objectId } = await params;
    const url = new URL(request.url);
    const hasPresign = Boolean(url.searchParams.get("sig"));

    let userId: string;

    if (hasPresign) {
      const verified = verifyObjectPresign({
        objectId,
        expires: url.searchParams.get("expires"),
        uid: url.searchParams.get("uid"),
        sig: url.searchParams.get("sig"),
      });
      userId = verified.userId;
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user) throw new AppError("预签名用户无效", 401, "PRESIGN_INVALID");
      const object = await requireAccessibleObject(objectId, user);
      const rangeHeader = request.headers.get("range");
      const read = await readStoredObject(object.storageKey, rangeHeader);

      if (shouldCountDownloadRequest(rangeHeader)) {
        await logDownloadEvent({
          objectId: object.id,
          userId: user.id,
          downloadType: DownloadType.AUTHENTICATED,
          result: DownloadResult.SERVED,
          bytesServed: read.end - read.start + 1,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        });
      }

      return createDownloadResponse(read, {
        fileName: object.originalName,
        mimeType: object.mimeType,
        etag: object.etag,
      });
    }

    const user = await requireApiUser(request, "read");
    userId = user.id;
    const object = await requireAccessibleObject(objectId, user);
    const rangeHeader = request.headers.get("range");
    const read = await readStoredObject(object.storageKey, rangeHeader);

    if (shouldCountDownloadRequest(rangeHeader)) {
      await logDownloadEvent({
        objectId: object.id,
        userId,
        downloadType: DownloadType.AUTHENTICATED,
        result: DownloadResult.SERVED,
        bytesServed: read.end - read.start + 1,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
    }

    return createDownloadResponse(read, {
      fileName: object.originalName,
      mimeType: object.mimeType,
      etag: object.etag,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
