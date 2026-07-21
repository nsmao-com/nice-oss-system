import { AppError } from "@/lib/http/errors";
import { env } from "@/lib/env";

export type RequestContext = {
  ipAddress: string;
  userAgent: string | null;
};

export function getRequestContext(request: Request): RequestContext {
  const forwarded = request.headers.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown";
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) || null;

  return { ipAddress: ipAddress.slice(0, 45), userAgent };
}

/** For RSC pages that only have Next headers(). */
export function getClientIpFromHeaderMap(headers: Headers | { get(name: string): string | null }) {
  const forwarded = headers.get("x-forwarded-for");
  return (
    forwarded?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  ).slice(0, 45);
}

function normalizeHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host === "127.0.0.1" || host === "::1" || host === "0.0.0.0") return "localhost";
  return host;
}

/** Strip optional www. so apex and www count as the same site. */
function siteHost(hostname: string) {
  const host = normalizeHost(hostname);
  return host.startsWith("www.") && host.length > 4 ? host.slice(4) : host;
}

function parseHostHeader(hostHeader: string | null) {
  if (!hostHeader) return null;
  const hostOnly = hostHeader.split(",")[0]?.trim() ?? "";
  if (!hostOnly) return null;

  if (hostOnly.startsWith("[")) {
    const end = hostOnly.indexOf("]");
    if (end === -1) return null;
    return hostOnly.slice(1, end);
  }

  const lastColon = hostOnly.lastIndexOf(":");
  if (lastColon > -1 && hostOnly.indexOf(":") === lastColon) {
    return hostOnly.slice(0, lastColon);
  }

  return hostOnly;
}

function hostnameFromUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

/**
 * Hostnames we trust for browser cookie CSRF checks.
 * Host-only on purpose: reverse proxies often rewrite request.url to
 * http://127.0.0.1:3000 while the browser Origin is https://public-host.
 */
function trustedHostnames(request: Request) {
  const hosts = new Set<string>();

  const add = (hostname: string | null | undefined) => {
    if (!hostname) return;
    const normalized = normalizeHost(hostname);
    hosts.add(normalized);
    hosts.add(siteHost(normalized));
  };

  add(hostnameFromUrl(env.appUrl));
  add(parseHostHeader(request.headers.get("x-forwarded-host")));
  add(parseHostHeader(request.headers.get("host")));
  add(hostnameFromUrl(request.url));

  return hosts;
}

function isTrustedOrigin(origin: string, request: Request) {
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    return false;
  }

  const originHost = normalizeHost(originUrl.hostname);
  const originSite = siteHost(originHost);
  const trusted = trustedHostnames(request);

  if (trusted.has(originHost) || trusted.has(originSite)) {
    return true;
  }

  // Local-dev convenience: any localhost-family origin is fine when the
  // request itself is also local (or APP_URL is local).
  if (originSite === "localhost") {
    for (const host of trusted) {
      if (siteHost(host) === "localhost") return true;
    }
  }

  return false;
}

function secFetchSite(request: Request) {
  return request.headers.get("sec-fetch-site")?.toLowerCase() ?? null;
}

/**
 * Browsers set Sec-Fetch-Site; clients cannot forge it.
 * same-origin / same-site means the page and the API share a site — accept.
 */
function isBrowserFirstParty(request: Request) {
  const site = secFetchSite(request);
  return site === "same-origin" || site === "same-site";
}

function isTrustedReferer(request: Request) {
  const referer = request.headers.get("referer");
  if (!referer) return false;
  return isTrustedOrigin(referer, request);
}

export function assertSameOrigin(request: Request, options?: { allowMissingOrigin?: boolean }) {
  const origin = request.headers.get("origin");
  const authorization = request.headers.get("authorization");
  const hasBearer = Boolean(authorization && /^Bearer\s+\S+/i.test(authorization));

  // Token clients (curl / scripts / automation) usually omit Origin.
  if (!origin) {
    if (options?.allowMissingOrigin || hasBearer) return;
    // Some same-site browser requests omit Origin; accept first-party hints.
    if (isBrowserFirstParty(request) || isTrustedReferer(request)) return;
    throw new AppError("请求来源无法验证", 403, "INVALID_ORIGIN");
  }

  // Fast path: modern browsers already classified this as first-party.
  // This alone fixes most reverse-proxy APP_URL / Host mismatches.
  if (isBrowserFirstParty(request)) return;

  if (!isTrustedOrigin(origin, request)) {
    throw new AppError("请求来源不受信任", 403, "INVALID_ORIGIN");
  }
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AppError("请求内容不是有效的 JSON", 400, "INVALID_JSON");
  }
}
