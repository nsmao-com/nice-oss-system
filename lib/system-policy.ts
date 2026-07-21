import { z } from "zod";

import { db } from "@/lib/db";
import { env } from "@/lib/env";

export const SYSTEM_POLICY_KEY = "system_policy";

function normalizeExtensionList(items: unknown, fallback: string[]) {
  if (!Array.isArray(items)) return fallback;
  return items
    .map((item) => String(item).trim().toLowerCase())
    .map((item) => (item.startsWith(".") ? item : `.${item}`))
    .filter(Boolean);
}

export const systemPolicySchema = z.object({
  maxUploadBytes: z.coerce
    .number({ error: "请填写单文件上传上限" })
    .int("必须是整数")
    .min(1024, "单文件至少 1 KB")
    .max(Number.MAX_SAFE_INTEGER, "上限过大"),
  defaultUserQuotaBytes: z.coerce
    .number({ error: "请填写默认用户配额" })
    .int("必须是整数")
    .min(0, "不能为负数")
    .max(Number.MAX_SAFE_INTEGER, "配额过大"),
  maxBucketsPerUser: z.coerce
    .number({ error: "请填写存储桶上限" })
    .int("必须是整数")
    .min(1, "至少允许 1 个存储桶")
    .max(10_000, "存储桶上限过大"),
  maxObjectsPerBucket: z.coerce
    .number({ error: "请填写单桶对象上限" })
    .int("必须是整数")
    .min(1, "至少允许 1 个对象")
    .max(1_000_000, "对象上限过大"),
  maxActiveSharesPerUser: z.coerce
    .number({ error: "请填写有效外链上限" })
    .int("必须是整数")
    .min(0, "不能为负数")
    .max(100_000, "外链上限过大"),
  maxShareExpiryDays: z.coerce
    .number({ error: "请填写外链最长有效期" })
    .int("必须是整数")
    .min(1, "至少 1 天")
    .max(3660, "有效期过长"),
  requireSharePassword: z.boolean({ error: "请选择是否强制分享密码" }),
  allowAnonymousShares: z.boolean({ error: "请选择是否允许无密码外链" }),
  blockedExtensions: z
    .array(z.string().trim().min(1).max(32))
    .max(200, "扩展名黑名单过多")
    .default([]),
  /** Empty = allow all (except blocked). Non-empty = only these extensions may upload. */
  allowedExtensions: z
    .array(z.string().trim().min(1).max(32))
    .max(200, "扩展名白名单过多")
    .default([]),
  allowedMimePrefixes: z
    .array(z.string().trim().min(1).max(64))
    .max(100, "MIME 白名单过多")
    .default([]),
  enableMagicByteCheck: z.boolean({ error: "请选择是否启用魔数校验" }).default(true),
  enableHeuristicMalwareScan: z.boolean({ error: "请选择是否启用启发式扫描" }).default(true),
  enableVirusScan: z.boolean({ error: "请选择是否启用病毒扫描" }).default(false),
  /** 0 = disabled */
  uploadRateLimitPerUserPerMinute: z.coerce
    .number({ error: "请填写上传频率限制" })
    .int("必须是整数")
    .min(0, "不能为负数")
    .max(10_000, "上传频率过大")
    .default(120),
  uploadRateLimitPerIpPerMinute: z.coerce
    .number({ error: "请填写 IP 上传频率限制" })
    .int("必须是整数")
    .min(0, "不能为负数")
    .max(20_000, "上传频率过大")
    .default(240),
  shareDownloadRateLimitPerIpPerMinute: z.coerce
    .number({ error: "请填写外链下载频率限制" })
    .int("必须是整数")
    .min(0, "不能为负数")
    .max(20_000, "下载频率过大")
    .default(120),
  blockDoubleExtensions: z.boolean({ error: "请选择是否拦截双扩展名" }).default(true),
  maintenanceMode: z.boolean({ error: "请选择维护模式状态" }),
  maintenanceMessage: z
    .string()
    .trim()
    .max(255, "维护提示不能超过 255 字符")
    .default(""),
  trashRetentionDays: z.coerce
    .number({ error: "请填写回收站保留天数" })
    .int("必须是整数")
    .min(1, "至少 1 天")
    .max(3660, "保留天数过长")
    .default(30),
  multipartThresholdBytes: z.coerce
    .number({ error: "请填写分片上传阈值" })
    .int("必须是整数")
    .min(1024 * 1024, "至少 1 MB")
    .max(Number.MAX_SAFE_INTEGER, "阈值过大")
    .default(8 * 1024 * 1024),
  multipartPartSizeBytes: z.coerce
    .number({ error: "请填写分片大小" })
    .int("必须是整数")
    .min(1024 * 1024, "至少 1 MB")
    .max(Number.MAX_SAFE_INTEGER, "分片大小过大")
    .default(8 * 1024 * 1024),
});

export type SystemPolicy = z.infer<typeof systemPolicySchema>;

export function defaultSystemPolicy(): SystemPolicy {
  return {
    maxUploadBytes: env.maxUploadBytes,
    defaultUserQuotaBytes: 10 * 1024 ** 3,
    maxBucketsPerUser: 50,
    maxObjectsPerBucket: 50_000,
    maxActiveSharesPerUser: 200,
    maxShareExpiryDays: 365,
    requireSharePassword: false,
    allowAnonymousShares: true,
    blockedExtensions: [
      ".exe",
      ".bat",
      ".cmd",
      ".com",
      ".msi",
      ".scr",
      ".ps1",
      ".vbs",
      ".js",
      ".jse",
      ".wsf",
      ".hta",
      ".php",
      ".phtml",
      ".asp",
      ".aspx",
      ".jsp",
      ".cgi",
      ".sh",
      ".bash",
    ],
    allowedExtensions: [],
    allowedMimePrefixes: [],
    enableMagicByteCheck: true,
    enableHeuristicMalwareScan: true,
    enableVirusScan: false,
    uploadRateLimitPerUserPerMinute: 120,
    uploadRateLimitPerIpPerMinute: 240,
    shareDownloadRateLimitPerIpPerMinute: 120,
    blockDoubleExtensions: true,
    maintenanceMode: false,
    maintenanceMessage: "系统维护中，请稍后再试。",
    trashRetentionDays: 30,
    multipartThresholdBytes: 8 * 1024 * 1024,
    multipartPartSizeBytes: 8 * 1024 * 1024,
  };
}

function normalizePolicy(raw: unknown): SystemPolicy {
  const defaults = defaultSystemPolicy();
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...defaults, ...(raw as Record<string, unknown>) }
      : defaults;

  const blockedExtensions = normalizeExtensionList(source.blockedExtensions, defaults.blockedExtensions);
  const allowedExtensions = normalizeExtensionList(source.allowedExtensions, defaults.allowedExtensions);
  const allowedMimePrefixes = Array.isArray(source.allowedMimePrefixes)
    ? source.allowedMimePrefixes.map((item) => String(item).trim().toLowerCase()).filter(Boolean)
    : defaults.allowedMimePrefixes;

  return systemPolicySchema.parse({
    ...source,
    blockedExtensions,
    allowedExtensions,
    allowedMimePrefixes,
    enableMagicByteCheck:
      typeof source.enableMagicByteCheck === "boolean"
        ? source.enableMagicByteCheck
        : defaults.enableMagicByteCheck,
    enableHeuristicMalwareScan:
      typeof source.enableHeuristicMalwareScan === "boolean"
        ? source.enableHeuristicMalwareScan
        : defaults.enableHeuristicMalwareScan,
    enableVirusScan:
      typeof source.enableVirusScan === "boolean" ? source.enableVirusScan : defaults.enableVirusScan,
    uploadRateLimitPerUserPerMinute:
      typeof source.uploadRateLimitPerUserPerMinute === "number"
        ? source.uploadRateLimitPerUserPerMinute
        : defaults.uploadRateLimitPerUserPerMinute,
    uploadRateLimitPerIpPerMinute:
      typeof source.uploadRateLimitPerIpPerMinute === "number"
        ? source.uploadRateLimitPerIpPerMinute
        : defaults.uploadRateLimitPerIpPerMinute,
    shareDownloadRateLimitPerIpPerMinute:
      typeof source.shareDownloadRateLimitPerIpPerMinute === "number"
        ? source.shareDownloadRateLimitPerIpPerMinute
        : defaults.shareDownloadRateLimitPerIpPerMinute,
    blockDoubleExtensions:
      typeof source.blockDoubleExtensions === "boolean"
        ? source.blockDoubleExtensions
        : defaults.blockDoubleExtensions,
    maintenanceMessage:
      typeof source.maintenanceMessage === "string"
        ? source.maintenanceMessage
        : defaults.maintenanceMessage,
  });
}

const POLICY_CACHE_TTL_MS = 30_000;

let policyCache: { value: SystemPolicy; expiresAt: number } | null = null;

export function invalidateSystemPolicyCache() {
  policyCache = null;
}

export async function getSystemPolicy(): Promise<SystemPolicy> {
  const now = Date.now();
  if (policyCache && policyCache.expiresAt > now) {
    return policyCache.value;
  }

  const row = await db.systemSetting.findUnique({
    where: { settingKey: SYSTEM_POLICY_KEY },
    select: { value: true },
  });
  const value = normalizePolicy(row?.value ?? null);
  policyCache = { value, expiresAt: now + POLICY_CACHE_TTL_MS };
  return value;
}

export async function saveSystemPolicy(policy: SystemPolicy, updatedById: string) {
  const value = systemPolicySchema.parse(policy);
  await db.systemSetting.upsert({
    where: { settingKey: SYSTEM_POLICY_KEY },
    create: {
      settingKey: SYSTEM_POLICY_KEY,
      value,
      updatedById,
    },
    update: {
      value,
      updatedById,
    },
  });
  policyCache = { value, expiresAt: Date.now() + POLICY_CACHE_TTL_MS };
  return value;
}

export function extensionOfName(name: string) {
  const base = name.trim().toLowerCase();
  const index = base.lastIndexOf(".");
  if (index <= 0 || index === base.length - 1) return "";
  return base.slice(index);
}

/** All dotted segments as extensions: a.php.jpg → [".jpg", ".php", ".php.jpg"] */
export function extensionCandidatesOfName(name: string) {
  const base = name.replaceAll("\\", "/").split("/").filter(Boolean).at(-1)?.toLowerCase() ?? "";
  const parts = base.split(".").filter(Boolean);
  if (parts.length < 2) return [] as string[];
  const out = new Set<string>();
  for (let i = 1; i < parts.length; i += 1) {
    out.add(`.${parts[i]}`);
    out.add(`.${parts.slice(i).join(".")}`);
  }
  return [...out];
}

export function assertSafeObjectFileName(name: string) {
  if (!name || /[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false as const, message: "文件名包含非法控制字符", code: "INVALID_FILE_NAME" };
  }
  if (name.includes("::$") || name.includes("%00")) {
    return { ok: false as const, message: "文件名包含危险序列", code: "INVALID_FILE_NAME" };
  }
  return { ok: true as const };
}

export function assertUploadAllowedByPolicy(
  policy: SystemPolicy,
  input: { fileName: string; objectKey: string; mimeType: string; sizeBytes?: number | null },
) {
  if (policy.maintenanceMode) {
    return {
      ok: false as const,
      message: policy.maintenanceMessage || "系统维护中，请稍后再试。",
      code: "MAINTENANCE_MODE",
    };
  }

  if (input.sizeBytes != null && input.sizeBytes > policy.maxUploadBytes) {
    return {
      ok: false as const,
      message: "文件超过系统上传上限",
      code: "UPLOAD_TOO_LARGE",
    };
  }

  for (const name of [input.fileName, input.objectKey]) {
    const safe = assertSafeObjectFileName(name);
    if (!safe.ok) return safe;
  }

  const finalCandidates = [input.fileName, input.objectKey]
    .map((item) => extensionOfName(item))
    .filter(Boolean);

  const allCandidates = [
    ...finalCandidates,
    ...extensionCandidatesOfName(input.fileName),
    ...extensionCandidatesOfName(input.objectKey),
  ];

  if (allCandidates.some((ext) => policy.blockedExtensions.includes(ext))) {
    return {
      ok: false as const,
      message: `禁止上传该类型文件：${[...new Set(allCandidates.filter((ext) => policy.blockedExtensions.includes(ext)))].join(", ")}`,
      code: "EXTENSION_BLOCKED",
    };
  }

  if (policy.blockDoubleExtensions) {
    const dangerousEmbedded = [".php", ".phtml", ".asp", ".aspx", ".jsp", ".cgi", ".exe", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".hta", ".scr"];
    const embeddedHit = allCandidates.find(
      (ext) =>
        dangerousEmbedded.includes(ext) &&
        !finalCandidates.includes(ext),
    );
    if (embeddedHit) {
      return {
        ok: false as const,
        message: `检测到伪装双扩展名（含 ${embeddedHit}），已拒绝上传`,
        code: "DOUBLE_EXTENSION_BLOCKED",
      };
    }
  }

  if (policy.allowedExtensions.length > 0) {
    if (!finalCandidates.length || finalCandidates.some((ext) => !policy.allowedExtensions.includes(ext))) {
      return {
        ok: false as const,
        message: `仅允许上传以下扩展名：${policy.allowedExtensions.join(", ")}`,
        code: "EXTENSION_NOT_ALLOWED",
      };
    }
  }

  if (policy.allowedMimePrefixes.length > 0) {
    const mime = input.mimeType.toLowerCase();
    const allowed = policy.allowedMimePrefixes.some(
      (prefix) => mime === prefix || mime.startsWith(prefix),
    );
    if (!allowed) {
      return {
        ok: false as const,
        message: "当前系统未开放该文件 MIME 类型",
        code: "MIME_NOT_ALLOWED",
      };
    }
  }

  return { ok: true as const };
}
