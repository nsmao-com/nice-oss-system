import { DownloadResult, DownloadType } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type LogDownloadInput = {
  objectId?: string | null;
  shareLinkId?: string | null;
  userId?: string | null;
  downloadType: DownloadType;
  result: DownloadResult;
  bytesServed?: number | bigint;
  ipAddress?: string | null;
  userAgent?: string | null;
};

/**
 * Persist a download / access attempt.
 * Never throws to the caller — analytics should not break downloads.
 */
export async function logDownloadEvent(input: LogDownloadInput) {
  try {
    await db.downloadLog.create({
      data: {
        objectId: input.objectId ?? null,
        shareLinkId: input.shareLinkId ?? null,
        userId: input.userId ?? null,
        downloadType: input.downloadType,
        result: input.result,
        bytesServed: BigInt(input.bytesServed ?? 0),
        ipAddress: input.ipAddress?.slice(0, 45) ?? null,
        userAgent: input.userAgent?.slice(0, 512) ?? null,
      },
    });
  } catch {
    // swallow — logging is best-effort
  }
}

/** Only count full/start-of-file downloads so Range retries don't inflate analytics. */
export function shouldCountDownloadRequest(rangeHeader: string | null) {
  if (!rangeHeader) return true;
  // bytes=0- / bytes=0-123 / bytes=0-
  return /^bytes=0-/i.test(rangeHeader.trim());
}

export function ownerScopedDownloadWhere(
  userId: string,
  isAdmin: boolean,
): Prisma.DownloadLogWhereInput {
  if (isAdmin) return {};
  return {
    OR: [
      { userId },
      { object: { bucket: { ownerId: userId } } },
      { shareLink: { object: { bucket: { ownerId: userId } } } },
      { shareLink: { createdById: userId } },
    ],
  };
}

export function dayKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildLastNDays(n: number, now = new Date()) {
  const days: { key: string; label: string; date: Date }[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - i);
    const key = dayKey(date);
    const label = `${date.getMonth() + 1}/${date.getDate()}`;
    days.push({ key, label, date });
  }
  return days;
}
