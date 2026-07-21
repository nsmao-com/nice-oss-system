import { requireApiUser } from "@/lib/auth/guards";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { completeMultipartUpload } from "@/lib/multipart";
import { serializeObject } from "@/lib/serializers";
import { z } from "zod";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ uploadToken: string }> };

const bodySchema = z
  .object({
    allowOverwrite: z.boolean().optional().default(false),
  })
  .optional()
  .default({ allowOverwrite: false });

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { uploadToken } = await params;
    const raw = await readJson<unknown>(request).catch(() => ({}));
    const input = bodySchema.parse(raw);
    const object = await completeMultipartUpload(uploadToken, user, context, {
      allowOverwrite: Boolean(input.allowOverwrite),
    });
    return Response.json({ object: serializeObject(object) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
