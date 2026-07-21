import { requireApiUser } from "@/lib/auth/guards";
import { env } from "@/lib/env";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, readJson } from "@/lib/http/request";
import { requireAccessibleObject } from "@/lib/permissions";
import {
  buildPresignedDownloadPath,
  createObjectPresign,
} from "@/lib/security/presign";
import { z } from "zod";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ objectId: string }> };

const schema = z.object({
  expiresInSeconds: z.coerce
    .number()
    .int()
    .min(30, "至少 30 秒")
    .max(7 * 24 * 60 * 60, "最长 7 天")
    .optional()
    .default(900),
});

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "read");
    const { objectId } = await params;
    await requireAccessibleObject(objectId, user);
    const input = schema.parse(await readJson<unknown>(request).catch(() => ({})));

    const signed = createObjectPresign({
      objectId,
      userId: user.id,
      expiresInSeconds: input.expiresInSeconds,
    });
    const path = buildPresignedDownloadPath(objectId, signed.query);
    const url = new URL(path, env.appUrl).toString();

    return Response.json({
      url,
      path,
      expiresAt: signed.expiresAt.toISOString(),
      expiresInSeconds: signed.expiresInSeconds,
    });
  } catch (error) {
    if (error instanceof AppError) return toErrorResponse(error);
    return toErrorResponse(error);
  }
}
