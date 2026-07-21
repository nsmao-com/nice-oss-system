import { cookies } from "next/headers";

import { DownloadResult, DownloadType } from "@/generated/prisma/enums";
import { logDownloadEvent } from "@/lib/download-log";
import { env } from "@/lib/env";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { getRequestContext } from "@/lib/http/request";
import { verifyShareGrant } from "@/lib/security/crypto";
import { normalizeShareToken, requireUsableShare, shareGrantCookieName } from "@/lib/shares";
import { serveShareDownload } from "@/lib/shares-download";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ token: string }> };

/** Alias of `/s/{token}` — kept for backward compatibility. */
export async function GET(request: Request, { params }: RouteContext) {
  const context = getRequestContext(request);
  try {
    const { token: rawToken } = await params;
    const token = normalizeShareToken(rawToken);
    const share = await requireUsableShare(token, context.ipAddress);

    if (share.passwordHash) {
      const grant = (await cookies()).get(shareGrantCookieName(share.id))?.value;
      if (!verifyShareGrant(grant, share.id)) {
        const unlockUrl = new URL(`/s/${encodeURIComponent(token)}/unlock`, env.appUrl);
        return Response.redirect(unlockUrl, 302);
      }
    }

    return await serveShareDownload(token, request);
  } catch (error) {
    if (error instanceof AppError && error.code === "SHARE_PASSWORD_REQUIRED") {
      const { token: rawToken } = await params;
      const token = normalizeShareToken(rawToken);
      const unlockUrl = new URL(`/s/${encodeURIComponent(token)}/unlock`, env.appUrl);
      return Response.redirect(unlockUrl, 302);
    }

    if (
      error instanceof AppError &&
      ["SHARE_NOT_FOUND", "SHARE_INACTIVE", "SHARE_EXPIRED", "SHARE_LIMIT_REACHED", "IP_NOT_ALLOWED"].includes(error.code)
    ) {
      await logDownloadEvent({
        downloadType: DownloadType.SHARED,
        result: DownloadResult.DENIED,
        bytesServed: 0,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
    }

    return toErrorResponse(error);
  }
}
