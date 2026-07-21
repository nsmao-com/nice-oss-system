import { z } from "zod";

const envSchema = z.object({
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1).default("nice_oss"),
  /** Per-process MariaDB pool size. Keep modest (PM2 fork=1 → 5~10). */
  DB_POOL_SIZE: z.coerce.number().int().min(2).max(50).default(8),
  DB_ACQUIRE_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(10_000),
  /** Idle-connection health ping timeout (ms). Remote MySQL often needs ≥5000. */
  DB_PING_TIMEOUT_MS: z.coerce.number().int().min(250).max(30_000).default(10_000),
  SESSION_SECRET: z.string().min(32),
  SHARE_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/),
  APP_URL: z.url(),
  OSS_STORAGE_ROOT: z.string().min(1).default(".data"),
  OSS_MAX_UPLOAD_BYTES: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).default(1_073_741_824),
  OSS_SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  /** Optional ClamAV daemon host. Empty = skip virus scan even if policy enables it. */
  OSS_CLAMAV_HOST: z.string().default(""),
  OSS_CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = envSchema.safeParse({
  DB_HOST: process.env.DB_HOST,
  DB_PORT: process.env.DB_PORT,
  DB_USER: process.env.DB_USER,
  DB_PASSWORD: process.env.DB_PASSWORD,
  DB_NAME: process.env.DB_NAME,
  DB_POOL_SIZE: process.env.DB_POOL_SIZE,
  DB_ACQUIRE_TIMEOUT_MS: process.env.DB_ACQUIRE_TIMEOUT_MS,
  DB_CONNECT_TIMEOUT_MS: process.env.DB_CONNECT_TIMEOUT_MS,
  DB_PING_TIMEOUT_MS: process.env.DB_PING_TIMEOUT_MS,
  SESSION_SECRET: process.env.SESSION_SECRET,
  SHARE_ENCRYPTION_KEY: process.env.SHARE_ENCRYPTION_KEY,
  APP_URL: process.env.APP_URL,
  OSS_STORAGE_ROOT: process.env.OSS_STORAGE_ROOT,
  OSS_MAX_UPLOAD_BYTES: process.env.OSS_MAX_UPLOAD_BYTES,
  OSS_SESSION_DAYS: process.env.OSS_SESSION_DAYS,
  OSS_CLAMAV_HOST: process.env.OSS_CLAMAV_HOST,
  OSS_CLAMAV_PORT: process.env.OSS_CLAMAV_PORT,
  NODE_ENV: process.env.NODE_ENV,
});

if (!parsed.success) {
  const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Invalid environment configuration: ${fields}`);
}

export const env = {
  dbHost: parsed.data.DB_HOST,
  dbPort: parsed.data.DB_PORT,
  dbUser: parsed.data.DB_USER,
  dbPassword: parsed.data.DB_PASSWORD,
  dbName: parsed.data.DB_NAME,
  dbPoolSize: parsed.data.DB_POOL_SIZE,
  dbAcquireTimeoutMs: parsed.data.DB_ACQUIRE_TIMEOUT_MS,
  dbConnectTimeoutMs: parsed.data.DB_CONNECT_TIMEOUT_MS,
  dbPingTimeoutMs: parsed.data.DB_PING_TIMEOUT_MS,
  sessionSecret: parsed.data.SESSION_SECRET,
  shareEncryptionKey: parsed.data.SHARE_ENCRYPTION_KEY,
  appUrl: parsed.data.APP_URL,
  storageRoot: parsed.data.OSS_STORAGE_ROOT,
  maxUploadBytes: parsed.data.OSS_MAX_UPLOAD_BYTES,
  sessionDays: parsed.data.OSS_SESSION_DAYS,
  clamavHost: parsed.data.OSS_CLAMAV_HOST.trim(),
  clamavPort: parsed.data.OSS_CLAMAV_PORT,
  nodeEnv: parsed.data.NODE_ENV,
} as const;
