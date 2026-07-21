import { cookies } from "next/headers";

import {
  assertShareUnlockAllowed,
  recordShareUnlockAttempt,
} from "@/lib/auth/rate-limit";
import { verifyPassword } from "@/lib/auth/password";
import { DownloadResult, DownloadType } from "@/generated/prisma/enums";
import { env } from "@/lib/env";
import { logDownloadEvent } from "@/lib/download-log";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { createShareGrant } from "@/lib/security/crypto";
import { normalizeShareToken, requireUsableShare, shareGrantCookieName } from "@/lib/shares";
import { shareUnlockSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ token: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const { token: rawToken } = await params;
    const token = normalizeShareToken(rawToken);
    const context = getRequestContext(request);

    await assertShareUnlockAllowed(token, context.ipAddress);

    let share: Awaited<ReturnType<typeof requireUsableShare>>;
    try {
      share = await requireUsableShare(token, context.ipAddress);
    } catch (error) {
      if (error instanceof AppError) {
        await logDownloadEvent({
          downloadType: DownloadType.SHARED,
          result: DownloadResult.DENIED,
          bytesServed: 0,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        });
      }
      throw error;
    }

    if (!share.passwordHash) {
      return Response.json({ success: true });
    }

    const input = shareUnlockSchema.parse(await readJson<unknown>(request));
    const matched = await verifyPassword(input.password, share.passwordHash);
    await recordShareUnlockAttempt(token, context.ipAddress, matched);

    if (!matched) {
      await logDownloadEvent({
        objectId: share.object?.id ?? null,
        shareLinkId: share.id,
        downloadType: DownloadType.SHARED,
        result: DownloadResult.DENIED,
        bytesServed: 0,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
      throw new AppError("分享密码不正确", 401, "INVALID_SHARE_PASSWORD");
    }

    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    (await cookies()).set(
      shareGrantCookieName(share.id),
      createShareGrant(share.id, expiresAt),
      {
        httpOnly: true,
        secure: env.nodeEnv === "production",
        sameSite: "lax",
        path: "/",
        expires: expiresAt,
      },
    );

    return Response.json({ success: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
