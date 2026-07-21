import { requireApiUser } from "@/lib/auth/guards";
import { toErrorResponse } from "@/lib/http/errors";
import {
  assertImageTransformSize,
  isTransformableImage,
  parseImageTransform,
  transformImageBuffer,
} from "@/lib/image-transform";
import { requireAccessibleObject } from "@/lib/permissions";
import { safeContentDisposition, safeServedMimeType } from "@/lib/security/content-type";
import { readStoredBuffer, readStoredObject } from "@/lib/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ objectId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const user = await requireApiUser(request, "read");
    const { objectId } = await params;
    const object = await requireAccessibleObject(objectId, user);
    const url = new URL(request.url);
    const transform = parseImageTransform(url.searchParams);
    const wantsTransform =
      Boolean(transform.width || transform.height || transform.quality) &&
      isTransformableImage(object.mimeType);

    if (wantsTransform) {
      assertImageTransformSize(object.sizeBytes);
      const input = await readStoredBuffer(object.storageKey);
      const { buffer, mimeType } = await transformImageBuffer(input, object.mimeType, transform);
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": mimeType,
          "Content-Disposition": safeContentDisposition(object.originalName, mimeType, true),
          "Cache-Control": "private, max-age=300",
          ETag: `"${object.etag}"`,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const read = await readStoredObject(object.storageKey);
    const headers = new Headers({
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=300",
      "Content-Disposition": safeContentDisposition(object.originalName, object.mimeType, true),
      "Content-Length": String(read.end - read.start + 1),
      "Content-Type": safeServedMimeType(object.mimeType),
      ETag: `"${object.etag}"`,
      "X-Content-Type-Options": "nosniff",
    });

    const { Readable } = await import("node:stream");
    return new Response(Readable.toWeb(read.stream) as unknown as BodyInit, {
      status: read.partial ? 206 : 200,
      headers,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
