import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";

import { UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import type { RequestContext } from "@/lib/http/request";
import { sha256 } from "@/lib/security/crypto";

export const SESSION_COOKIE = "nice_oss_session";

export async function createSession(userId: string, context: RequestContext) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + env.sessionDays * 24 * 60 * 60 * 1000);

  await db.session.create({
    data: {
      id: sha256(token),
      userId,
      expiresAt,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function getCurrentSessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function getCurrentSessionId() {
  const token = await getCurrentSessionToken();
  return token ? sha256(token) : null;
}

export async function getCurrentUser() {
  const token = await getCurrentSessionToken();
  if (!token) return null;

  const sessionId = sha256(token);
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { user: true },
  });

  if (!session || session.expiresAt <= new Date() || session.user.status !== UserStatus.ACTIVE) {
    if (session) await db.session.deleteMany({ where: { id: sessionId } });
    return null;
  }

  // Touch lastSeen asynchronously — never hold the request (or a pool slot) on it.
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    void db.session
      .updateMany({
        where: { id: sessionId },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => undefined);
  }

  return session.user;
}

export async function listUserSessions(userId: string) {
  const now = new Date();
  return db.session.findMany({
    where: { userId, expiresAt: { gt: now } },
    orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
    },
  });
}

export async function revokeUserSession(userId: string, sessionId: string) {
  return db.session.deleteMany({ where: { id: sessionId, userId } });
}

export async function revokeOtherUserSessions(userId: string, keepSessionId: string) {
  return db.session.deleteMany({
    where: {
      userId,
      id: { not: keepSessionId },
    },
  });
}

export async function destroyCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (token) {
    await db.session.deleteMany({ where: { id: sha256(token) } });
  }

  cookieStore.delete(SESSION_COOKIE);
}

export function destroyUserSessions(userId: string) {
  return db.session.deleteMany({ where: { userId } });
}
