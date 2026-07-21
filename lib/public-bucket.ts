import { Readable } from "node:stream";

import { AppError } from "@/lib/http/errors";
import { safeContentDisposition, safeServedMimeType } from "@/lib/security/content-type";
import type { StoredObjectRead } from "@/lib/storage";

export function parseStringListJson(value: unknown): string[] | null {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  return value.map((item) => String(item).trim()).filter(Boolean);
}

export function applyBucketCorsHeaders(
  headers: Headers,
  request: Request,
  corsOrigins: string[] | null,
) {
  if (!corsOrigins?.length) return;
  const origin = request.headers.get("origin");
  if (!origin) return;

  const allowed =
    corsOrigins.includes("*") || corsOrigins.some((entry) => entry === origin);
  if (!allowed) return;

  headers.set("Access-Control-Allow-Origin", corsOrigins.includes("*") ? "*" : origin);
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Range, Content-Type");
  headers.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, ETag");
  headers.append("Vary", "Origin");
}

export function assertRefererAllowed(request: Request, refererAllowlist: string[] | null) {
  if (!refererAllowlist?.length) return;

  const referer = request.headers.get("referer");
  if (!referer) {
    throw new AppError("缺少 Referer，无法访问公开对象", 403, "REFERER_DENIED");
  }

  let refererHost: string;
  try {
    refererHost = new URL(referer).origin;
  } catch {
    throw new AppError("Referer 无效", 403, "REFERER_DENIED");
  }

  const allowed = refererAllowlist.some((entry) => {
    const normalized = entry.trim();
    if (!normalized) return false;
    if (normalized === "*") return true;
    try {
      const asUrl = normalized.includes("://") ? new URL(normalized).origin : null;
      if (asUrl) return refererHost === asUrl || referer.startsWith(normalized);
    } catch {
      // fall through to prefix match
    }
    return referer.startsWith(normalized) || refererHost === normalized;
  });

  if (!allowed) {
    throw new AppError("Referer 不在允许列表中", 403, "REFERER_DENIED");
  }
}

export function createPublicObjectResponse(
  read: StoredObjectRead,
  descriptor: { mimeType: string; etag: string; fileName?: string },
  extraHeaders?: Headers,
) {
  const mimeType = safeServedMimeType(descriptor.mimeType);
  const headers = new Headers(extraHeaders);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=3600");
  headers.set("Content-Length", String(read.end - read.start + 1));
  headers.set("Content-Type", mimeType);
  headers.set("ETag", `"${descriptor.etag}"`);
  headers.set("X-Content-Type-Options", "nosniff");

  if (descriptor.fileName) {
    headers.set("Content-Disposition", safeContentDisposition(descriptor.fileName, descriptor.mimeType, true));
  }

  if (read.partial) {
    headers.set("Content-Range", `bytes ${read.start}-${read.end}/${read.totalSize}`);
  }

  return new Response(Readable.toWeb(read.stream) as unknown as BodyInit, {
    status: read.partial ? 206 : 200,
    headers,
  });
}
