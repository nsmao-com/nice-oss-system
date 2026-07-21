import { PrismaMariaDb } from "@prisma/adapter-mariadb";

import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

/**
 * Next.js (dev HMR + multi-bundle) can re-evaluate this module.
 * Always pin both the MariaDB pool factory and PrismaClient on globalThis,
 * otherwise orphan pools exhaust MySQL and surface:
 *   pool timeout: failed to retrieve a connection from pool
 *   (pool connections: active=0 idle=0 limit=N)
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaAdapter?: PrismaMariaDb;
  prismaPoolKey?: string;
};

function poolKey() {
  return [
    env.dbHost,
    env.dbPort,
    env.dbUser,
    env.dbName,
    env.dbPoolSize,
    env.dbAcquireTimeoutMs,
    env.dbConnectTimeoutMs,
    env.dbPingTimeoutMs,
    "v3",
  ].join("|");
}

function isRecoverablePoolNoise(err: unknown) {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" &&
          err &&
          "message" in err &&
          typeof (err as { message: unknown }).message === "string"
        ? (err as { message: string }).message
        : String(err);
  const errno =
    typeof err === "object" && err && "errno" in err ? Number((err as { errno: unknown }).errno) : undefined;
  return errno === 45042 || /Ping timeout|ER_PING_TIMEOUT|no:\s*45042/i.test(message);
}

function createAdapter() {
  const config = {
    host: env.dbHost,
    port: env.dbPort,
    user: env.dbUser,
    password: env.dbPassword,
    database: env.dbName,
    connectionLimit: env.dbPoolSize,
    acquireTimeout: env.dbAcquireTimeoutMs,
    connectTimeout: env.dbConnectTimeoutMs,
    // Recycle idle sockets (seconds) before MySQL wait_timeout kills them.
    idleTimeout: 45,
    // Skip health ping if borrowed recently (reduces false Ping timeout on remote DB).
    minDelayValidation: 5_000,
    // Connector default is 250ms — far too low for remote / Baota MySQL.
    pingTimeout: env.dbPingTimeoutMs,
    // TCP keepalive helps detect dead sockets without pool-validation pings.
    keepAliveDelay: 10_000,
    allowPublicKeyRetrieval: true,
    leakDetectionTimeout: env.nodeEnv === "development" ? 30_000 : 0,
    logger: {
      error: (err: unknown) => {
        // Pool validation ping failures are recoverable (discard + retry).
        // Do not console.* — Next.js overlays treat them as Console Error.
        if (isRecoverablePoolNoise(err)) return;
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[db] ${message}`);
      },
    },
  };
  return new PrismaMariaDb(config);
}

function createPrismaClient() {
  const key = poolKey();
  if (globalForPrisma.prismaPoolKey !== key) {
    const previous = globalForPrisma.prisma;
    globalForPrisma.prisma = undefined;
    globalForPrisma.prismaAdapter = undefined;
    globalForPrisma.prismaPoolKey = key;
    void previous?.$disconnect().catch(() => undefined);
  }

  const adapter = globalForPrisma.prismaAdapter ?? createAdapter();
  globalForPrisma.prismaAdapter = adapter;
  return new PrismaClient({
    adapter,
    log: env.nodeEnv === "development" ? ["error", "warn"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();
globalForPrisma.prisma = db;
