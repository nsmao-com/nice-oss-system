import { contentDisposition, contentDispositionInline } from "@/lib/storage/keys";

const EXECUTABLE_BROWSER_TYPES = [
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "text/xml",
  "application/xml",
  "application/javascript",
  "text/javascript",
  "text/css",
];

export function isExecutableBrowserMime(mimeType: string) {
  const mime = mimeType.toLowerCase().split(";")[0].trim();
  return EXECUTABLE_BROWSER_TYPES.some((item) => mime === item || mime.startsWith(`${item}+`));
}

/** Prefer attachment for HTML/SVG/JS to reduce stored-XSS via public/inline preview. */
export function safeContentDisposition(fileName: string, mimeType: string, preferInline = false) {
  if (!preferInline || isExecutableBrowserMime(mimeType)) {
    return contentDisposition(fileName);
  }
  return contentDispositionInline(fileName);
}

export function safeServedMimeType(mimeType: string) {
  if (isExecutableBrowserMime(mimeType)) {
    return "application/octet-stream";
  }
  return mimeType || "application/octet-stream";
}
