/**
 * Shared Content-Security-Policy for proxy + next.config.
 * Keep directives aligned so one layer does not override the other into a broken state.
 */
export function buildContentSecurityPolicy(isProd = process.env.NODE_ENV === "production"): string {
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline'"
    : // React / Next.js Fast Refresh need eval in development only.
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  const connectSrc = isProd
    ? "connect-src 'self'"
    : // Webpack/Turbopack HMR websockets.
      "connect-src 'self' ws: wss:";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "object-src 'none'",
    // Avatars / remote thumbnails / data URLs / object preview blobs.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    scriptSrc,
    connectSrc,
    // PDF preview iframe + silent download iframe.
    "frame-src 'self' blob:",
    // Audio / video object preview.
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
  ];

  if (isProd) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}
