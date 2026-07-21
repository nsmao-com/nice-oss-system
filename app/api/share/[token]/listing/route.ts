import { cookies } from "next/headers";

import { ObjectStatus, ShareType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { getRequestContext } from "@/lib/http/request";
import { verifyShareGrant } from "@/lib/security/crypto";
import { normalizeShareToken, requireUsableShare, shareGrantCookieName } from "@/lib/shares";
import { objectKeyMatchesSharePrefix } from "@/lib/shares-prefix";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ token: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { token: rawToken } = await params;
    const token = normalizeShareToken(rawToken);
    const context = getRequestContext(request);
    const share = await requireUsableShare(token, context.ipAddress);

    if (share.shareType !== ShareType.PREFIX) {
      throw new AppError("该外链不是目录分享", 400, "SHARE_NOT_PREFIX");
    }

    if (share.passwordHash) {
      const grant = (await cookies()).get(shareGrantCookieName(share.id))?.value;
      if (!verifyShareGrant(grant, share.id)) {
        throw new AppError("请输入分享密码后再访问", 401, "SHARE_PASSWORD_REQUIRED");
      }
    }

    const bucketId = share.bucketId!;
    const prefix = share.prefix ?? "";
    const url = new URL(request.url);
    const take = Math.min(Number(url.searchParams.get("limit") || 100), 500);

    const objects = await db.storageObject.findMany({
      where: {
        bucketId,
        status: ObjectStatus.ACTIVE,
      },
      orderBy: { objectKey: "asc" },
      take: 1000,
      select: {
        id: true,
        objectKey: true,
        originalName: true,
        sizeBytes: true,
        mimeType: true,
        updatedAt: true,
      },
    });

    const filtered = objects.filter((object) =>
      objectKeyMatchesSharePrefix(object.objectKey, prefix),
    );

    const page = filtered.slice(0, take);
    const nextCursor = filtered.length > take ? page[page.length - 1]?.objectKey ?? null : null;

    return Response.json({
      share: {
        id: share.id,
        shareType: share.shareType,
        prefix: share.prefix,
        bucket: share.bucket,
      },
      objects: page.map((object) => ({
        id: object.id,
        objectKey: object.objectKey,
        originalName: object.originalName,
        sizeBytes: object.sizeBytes.toString(),
        mimeType: object.mimeType,
        updatedAt: object.updatedAt,
        downloadUrl: `/api/share/${encodeURIComponent(token)}/download?objectKey=${encodeURIComponent(object.objectKey)}`,
      })),
      nextCursor,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
