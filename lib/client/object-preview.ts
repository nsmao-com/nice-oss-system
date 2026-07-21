export type { PreviewKind } from "@/lib/preview/detect";
export { previewKindFor, previewKindForMime, previewKindLabel } from "@/lib/preview/detect";

export function objectPreviewUrl(objectId: string, options?: { width?: number }) {
  const params = new URLSearchParams();
  if (options?.width) params.set("w", String(options.width));
  const query = params.toString();
  return `/api/objects/${objectId}/preview${query ? `?${query}` : ""}`;
}

export function objectPreviewMetaUrl(objectId: string) {
  return `/api/objects/${objectId}/preview/meta`;
}
