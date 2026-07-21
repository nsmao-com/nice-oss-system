import { isIP } from "node:net";

import { AppError } from "@/lib/http/errors";

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function matchCidrV4(ip: string, cidr: string) {
  const [base, bitsRaw] = cidr.split("/");
  if (!base || isIP(base) !== 4 || isIP(ip) !== 4) return false;
  const bits = Number(bitsRaw);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

/** Normalize allowlist entries: exact IP or CIDR. */
export function normalizeIpAllowlist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => String(item).trim())
    .filter(Boolean)
    .slice(0, 200);
}

export function isIpAllowed(clientIp: string | null | undefined, allowlist: string[] | null | undefined) {
  if (!allowlist?.length) return true;
  if (!clientIp || clientIp === "unknown") return false;

  const ip = clientIp.replace(/^::ffff:/i, "");
  return allowlist.some((entry) => {
    const rule = entry.trim();
    if (!rule) return false;
    if (rule === "*") return true;
    if (rule.includes("/")) {
      return matchCidrV4(ip, rule);
    }
    return ip === rule || clientIp === rule;
  });
}

export function assertIpAllowlist(
  clientIp: string | null | undefined,
  allowlist: string[] | null | undefined,
  message = "当前 IP 不在允许访问列表中",
) {
  if (!isIpAllowed(clientIp, allowlist)) {
    throw new AppError(message, 403, "IP_NOT_ALLOWED");
  }
}

export function parseIpAllowlistInput(value: unknown) {
  const list = normalizeIpAllowlist(value);
  for (const entry of list) {
    if (entry === "*") continue;
    if (entry.includes("/")) {
      const [base, bitsRaw] = entry.split("/");
      const bits = Number(bitsRaw);
      if (isIP(base || "") !== 4 || !Number.isInteger(bits) || bits < 0 || bits > 32) {
        throw new AppError(`IP/CIDR 无效：${entry}`, 400, "INVALID_IP_ALLOWLIST");
      }
      continue;
    }
    if (!isIP(entry)) {
      throw new AppError(`IP 地址无效：${entry}`, 400, "INVALID_IP_ALLOWLIST");
    }
  }
  return list;
}
