import { z } from "zod";

import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/http/errors";

export const STORAGE_BACKEND_KEY = "storage_backend";

export const STORAGE_PRESETS = [
  {
    id: "local",
    label: "本地磁盘",
    provider: "local" as const,
    hint: "文件保存在服务器本机目录（OSS_STORAGE_ROOT）",
  },
  {
    id: "cloudflare_r2",
    label: "Cloudflare R2",
    provider: "s3" as const,
    hint: "S3 兼容 · Endpoint 形如 https://<accountid>.r2.cloudflarestorage.com",
    forcePathStyle: false,
    region: "auto",
  },
  {
    id: "aliyun_oss",
    label: "阿里云 OSS",
    provider: "s3" as const,
    hint: "S3 兼容 · Endpoint 形如 https://oss-cn-hangzhou.aliyuncs.com",
    forcePathStyle: false,
    region: "oss-cn-hangzhou",
  },
  {
    id: "tencent_cos",
    label: "腾讯云 COS",
    provider: "s3" as const,
    hint: "S3 兼容 · Endpoint 形如 https://cos.ap-guangzhou.myqcloud.com",
    forcePathStyle: false,
    region: "ap-guangzhou",
  },
  {
    id: "custom_s3",
    label: "自定义 S3",
    provider: "s3" as const,
    hint: "任意 S3 兼容对象存储（MinIO、AWS S3 等）",
    forcePathStyle: true,
    region: "us-east-1",
  },
] as const;

export type StoragePresetId = (typeof STORAGE_PRESETS)[number]["id"];

const s3ConfigSchema = z.object({
  endpoint: z.string().trim().max(512).default(""),
  region: z.string().trim().min(1).max(64).default("auto"),
  bucket: z.string().trim().max(191).default(""),
  accessKeyId: z.string().trim().max(191).default(""),
  secretAccessKey: z.string().trim().max(512).default(""),
  forcePathStyle: z.boolean().default(true),
  publicBaseUrl: z.string().trim().max(512).default(""),
});

export const storageBackendSchema = z.object({
  provider: z.enum(["local", "s3"]),
  preset: z.enum(["local", "cloudflare_r2", "aliyun_oss", "tencent_cos", "custom_s3"]),
  displayName: z.string().trim().min(1).max(80),
  rootPathHint: z.string().trim().max(512).default(""),
  s3: s3ConfigSchema,
});

export type StorageBackendConfig = z.infer<typeof storageBackendSchema>;
export type StorageBackendPublic = Omit<StorageBackendConfig, "s3"> & {
  s3: Omit<StorageBackendConfig["s3"], "secretAccessKey"> & {
    secretAccessKeySet: boolean;
  };
};

export function defaultStorageBackend(): StorageBackendConfig {
  return {
    provider: "local",
    preset: "local",
    displayName: "本地磁盘",
    rootPathHint: env.storageRoot,
    s3: {
      endpoint: "",
      region: "auto",
      bucket: "",
      accessKeyId: "",
      secretAccessKey: "",
      forcePathStyle: true,
      publicBaseUrl: "",
    },
  };
}

function normalizeBackend(raw: unknown): StorageBackendConfig {
  const defaults = defaultStorageBackend();
  if (!raw || typeof raw !== "object") return defaults;
  const source = raw as Record<string, unknown>;
  const s3Raw =
    source.s3 && typeof source.s3 === "object" ? (source.s3 as Record<string, unknown>) : {};

  const parsed = storageBackendSchema.safeParse({
    provider: source.provider === "s3" ? "s3" : "local",
    preset:
      typeof source.preset === "string" &&
      ["local", "cloudflare_r2", "aliyun_oss", "tencent_cos", "custom_s3"].includes(source.preset)
        ? source.preset
        : source.provider === "s3"
          ? "custom_s3"
          : "local",
    displayName:
      typeof source.displayName === "string" && source.displayName.trim()
        ? source.displayName.trim()
        : defaults.displayName,
    rootPathHint:
      typeof source.rootPathHint === "string" ? source.rootPathHint : defaults.rootPathHint,
    s3: {
      endpoint: typeof s3Raw.endpoint === "string" ? s3Raw.endpoint : "",
      region: typeof s3Raw.region === "string" && s3Raw.region ? s3Raw.region : "auto",
      bucket: typeof s3Raw.bucket === "string" ? s3Raw.bucket : "",
      accessKeyId: typeof s3Raw.accessKeyId === "string" ? s3Raw.accessKeyId : "",
      secretAccessKey: typeof s3Raw.secretAccessKey === "string" ? s3Raw.secretAccessKey : "",
      forcePathStyle: typeof s3Raw.forcePathStyle === "boolean" ? s3Raw.forcePathStyle : true,
      publicBaseUrl: typeof s3Raw.publicBaseUrl === "string" ? s3Raw.publicBaseUrl : "",
    },
  });

  return parsed.success ? parsed.data : defaults;
}

const CACHE_TTL_MS = 15_000;
let cache: { value: StorageBackendConfig; expiresAt: number } | null = null;

export function invalidateStorageBackendCache() {
  cache = null;
}

export async function getStorageBackend(): Promise<StorageBackendConfig> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.value;

  const row = await db.systemSetting.findUnique({
    where: { settingKey: STORAGE_BACKEND_KEY },
    select: { value: true },
  });
  const value = normalizeBackend(row?.value ?? null);
  if (value.provider === "local" && !value.rootPathHint) {
    value.rootPathHint = env.storageRoot;
  }
  cache = { value, expiresAt: now + CACHE_TTL_MS };
  return value;
}

export async function saveStorageBackend(input: StorageBackendConfig, updatedById: string) {
  const value = storageBackendSchema.parse(input);
  if (value.provider === "s3") {
    if (!value.s3.endpoint || !value.s3.bucket || !value.s3.accessKeyId) {
      throw new AppError("S3 配置不完整：需要 Endpoint、Bucket 与 Access Key", 400, "INVALID_STORAGE");
    }
    if (!value.s3.secretAccessKey) {
      const current = await getStorageBackend();
      if (!current.s3.secretAccessKey) {
        throw new AppError("请填写 Secret Access Key", 400, "INVALID_STORAGE");
      }
      value.s3.secretAccessKey = current.s3.secretAccessKey;
    }
  }

  await db.systemSetting.upsert({
    where: { settingKey: STORAGE_BACKEND_KEY },
    create: {
      settingKey: STORAGE_BACKEND_KEY,
      value,
      updatedById,
    },
    update: {
      value,
      updatedById,
    },
  });
  cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

export function toPublicStorageBackend(config: StorageBackendConfig): StorageBackendPublic {
  const { secretAccessKey, ...restS3 } = config.s3;
  return {
    ...config,
    s3: {
      ...restS3,
      secretAccessKeySet: Boolean(secretAccessKey),
    },
  };
}

export function describeStorageLocation(config: StorageBackendConfig) {
  if (config.provider === "local") {
    return {
      providerLabel: config.displayName || "本地磁盘",
      detail: config.rootPathHint || env.storageRoot,
    };
  }
  const endpoint = config.s3.endpoint || "未配置 Endpoint";
  const bucket = config.s3.bucket || "未配置 Bucket";
  return {
    providerLabel: config.displayName || "对象存储",
    detail: `${bucket} @ ${endpoint}`,
  };
}
