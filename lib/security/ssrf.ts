import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

import { AppError } from "@/lib/http/errors";

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function isPrivateIpv4(ip: string) {
  const value = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt("0.0.0.0"), ipv4ToInt("0.255.255.255")],
    [ipv4ToInt("10.0.0.0"), ipv4ToInt("10.255.255.255")],
    [ipv4ToInt("100.64.0.0"), ipv4ToInt("100.127.255.255")],
    [ipv4ToInt("127.0.0.0"), ipv4ToInt("127.255.255.255")],
    [ipv4ToInt("169.254.0.0"), ipv4ToInt("169.254.255.255")],
    [ipv4ToInt("172.16.0.0"), ipv4ToInt("172.31.255.255")],
    [ipv4ToInt("192.0.0.0"), ipv4ToInt("192.0.0.255")],
    [ipv4ToInt("192.168.0.0"), ipv4ToInt("192.168.255.255")],
    [ipv4ToInt("198.18.0.0"), ipv4ToInt("198.19.255.255")],
    [ipv4ToInt("224.0.0.0"), ipv4ToInt("255.255.255.255")],
  ];
  return ranges.some(([start, end]) => value >= start && value <= end);
}

function isPrivateIpv6(ip: string) {
  const normalized = ip.toLowerCase();
  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:") ||
    normalized.startsWith("::ffff:")
  );
}

function normalizedMappedIpv4(ip: string) {
  const lower = ip.toLowerCase();
  if (!lower.startsWith("::ffff:")) return null;
  const mapped = lower.slice("::ffff:".length);
  return isIP(mapped) === 4 ? mapped : null;
}

export function isPrivateOrLocalIp(ip: string) {
  const version = isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) {
    const mapped = normalizedMappedIpv4(ip);
    if (mapped) return isPrivateIpv4(mapped);
    return isPrivateIpv6(ip);
  }
  return true;
}

/** Block SSRF targets before server-side URL fetch. */
export async function assertSafeRemoteUrl(rawUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError("远程地址无效", 400, "INVALID_REMOTE_URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AppError("仅支持 http/https 远程地址", 400, "UNSUPPORTED_URL");
  }
  if (parsed.username || parsed.password) {
    throw new AppError("远程地址不允许包含账号密码", 400, "UNSAFE_REMOTE_URL");
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new AppError("禁止访问内网或本机地址", 400, "SSRF_BLOCKED");
  }

  if (isIP(hostname)) {
    if (isPrivateOrLocalIp(hostname)) {
      throw new AppError("禁止访问内网或本机地址", 400, "SSRF_BLOCKED");
    }
    return parsed;
  }

  let records: Array<{ address: string }>;
  try {
    records = await dnsLookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppError("无法解析远程主机名", 400, "REMOTE_DNS_FAILED");
  }

  if (!records.length || records.some((item) => isPrivateOrLocalIp(item.address))) {
    throw new AppError("禁止访问内网或本机地址", 400, "SSRF_BLOCKED");
  }

  return parsed;
}

/** Fetch remote URL with SSRF checks on each redirect hop. */
export async function fetchSafeRemoteUrl(
  rawUrl: string,
  init: { signal?: AbortSignal; headers?: HeadersInit; maxRedirects?: number } = {},
) {
  const maxRedirects = init.maxRedirects ?? 5;
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const safeUrl = await assertSafeRemoteUrl(current);
    const response = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: init.signal,
      headers: init.headers,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new AppError("远程重定向缺少 Location", 502, "FETCH_URL_BAD_REDIRECT");
      }
      current = new URL(location, safeUrl).toString();
      continue;
    }

    return response;
  }

  throw new AppError("远程重定向次数过多", 502, "FETCH_URL_TOO_MANY_REDIRECTS");
}
