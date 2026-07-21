import { BucketStatus, ObjectStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { getRequestContext } from "@/lib/http/request";
import {
  assertImageTransformSize,
  isTransformableImage,
  parseImageTransform,
  transformImageBuffer,
} from "@/lib/image-transform";
import {
  applyBucketCorsHeaders,
  assertRefererAllowed,
  createPublicObjectResponse,
  parseStringListJson,
} from "@/lib/public-bucket";
import { assertIpAllowlist, normalizeIpAllowlist } from "@/lib/security/ip-allowlist";
import { normalizeObjectKey } from "@/lib/storage/keys";
import { readStoredBuffer, readStoredObject } from "@/lib/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketSlug: string; objectKey: string[] }> };

export async function OPTIONS(request: Request, { params }: RouteContext) {
  try {
    const { bucketSlug } = await params;
    const bucket = await db.bucket.findUnique({ where: { slug: bucketSlug } });
    const headers = new Headers();
    if (bucket?.publicRead && bucket.status === BucketStatus.ACTIVE) {
      applyBucketCorsHeaders(headers, request, parseStringListJson(bucket.corsOrigins));
    }
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const context = getRequestContext(request);
    const { bucketSlug, objectKey: keyParts } = await params;
    const bucket = await db.bucket.findUnique({ where: { slug: bucketSlug } });

    if (!bucket || !bucket.publicRead || bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("对象不存在或不可公开访问", 404, "PUBLIC_OBJECT_NOT_FOUND");
    }

    assertRefererAllowed(request, parseStringListJson(bucket.refererAllowlist));
    assertIpAllowlist(
      context.ipAddress,
      normalizeIpAllowlist(bucket.ipAllowlist),
      "当前 IP 无权访问此公开对象",
    );

    const objectKey = normalizeObjectKey(keyParts.join("/"));
    const object = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });

    if (!object || object.status !== ObjectStatus.ACTIVE) {
      throw new AppError("对象不存在", 404, "OBJECT_NOT_FOUND");
    }

    const url = new URL(request.url);
    const transform = parseImageTransform(url.searchParams);
    const wantsTransform = Boolean(transform.width || transform.height || transform.quality);

    const responseHeaders = new Headers();
    applyBucketCorsHeaders(responseHeaders, request, parseStringListJson(bucket.corsOrigins));

    if (wantsTransform && isTransformableImage(object.mimeType)) {
      assertImageTransformSize(object.sizeBytes);
      const input = await readStoredBuffer(object.storageKey);
      const transformed = await transformImageBuffer(input, object.mimeType, transform);
      responseHeaders.set("Content-Type", transformed.mimeType);
      responseHeaders.set("Cache-Control", "public, max-age=3600");
      responseHeaders.set("Content-Length", String(transformed.buffer.length));
      responseHeaders.set("ETag", `"${object.etag}"`);
      return new Response(new Uint8Array(transformed.buffer), { status: 200, headers: responseHeaders });
    }

    const read = await readStoredObject(object.storageKey, request.headers.get("range"));
    return createPublicObjectResponse(
      read,
      { mimeType: object.mimeType, etag: object.etag, fileName: object.originalName },
      responseHeaders,
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function HEAD(request: Request, context: RouteContext) {
  const response = await GET(request, context);
  return new Response(null, {
    status: response.status,
    headers: response.headers,
  });
}
