import { Readable } from "node:stream";

import type { StoredObjectRead } from "@/lib/storage";
import { safeContentDisposition, safeServedMimeType } from "@/lib/security/content-type";

type DownloadDescriptor = {
  fileName: string;
  mimeType: string;
  etag: string;
};

export function createDownloadResponse(
  read: StoredObjectRead,
  descriptor: DownloadDescriptor,
  cacheControl = "private, no-store",
) {
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "Content-Disposition": safeContentDisposition(descriptor.fileName, descriptor.mimeType, false),
    "Content-Length": String(read.end - read.start + 1),
    "Content-Type": safeServedMimeType(descriptor.mimeType),
    ETag: `"${descriptor.etag}"`,
    "X-Content-Type-Options": "nosniff",
  });

  if (read.partial) {
    headers.set("Content-Range", `bytes ${read.start}-${read.end}/${read.totalSize}`);
  }

  return new Response(Readable.toWeb(read.stream) as unknown as BodyInit, {
    status: read.partial ? 206 : 200,
    headers,
  });
}
