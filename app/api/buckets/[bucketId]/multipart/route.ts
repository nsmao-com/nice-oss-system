import { z } from "zod";

import { requireApiUser } from "@/lib/auth/guards";
import { initMultipartUpload } from "@/lib/multipart";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, readJson } from "@/lib/http/request";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketId: string }> };

const initSchema = z.object({
  objectKey: z.string().trim().min(1).max(512),
  fileName: z.string().trim().max(255).optional(),
  mimeType: z.string().trim().max(191).optional(),
  partSize: z.coerce.number().int().min(1024 * 1024).optional(),
});

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const { bucketId } = await params;
    const input = initSchema.parse(await readJson<unknown>(request));
    const objectKey = normalizeObjectKey(input.objectKey);
    const { upload, partSizeBytes } = await initMultipartUpload(bucketId, user, {
      objectKey,
      fileName: input.fileName ?? objectNameFromKey(objectKey),
      mimeType: input.mimeType ?? "application/octet-stream",
      partSize: input.partSize ?? null,
    });

    return Response.json(
      {
        uploadToken: upload.uploadToken,
        uploadId: upload.id,
        bucketId: upload.bucketId,
        objectKey: upload.objectKey,
        partSizeBytes,
        expiresAt: upload.expiresAt,
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
