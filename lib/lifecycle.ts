import { ObjectStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { permanentlyDeleteObject } from "@/lib/objects/delete";
import { getSystemPolicy } from "@/lib/system-policy";

let purgeInFlight: Promise<{ purged: number; scanned: number; skipped: boolean }> | null = null;
let lastPurgeStartedAt = 0;

const MIN_PURGE_INTERVAL_MS = 60_000;
const PURGE_BATCH_SIZE = 50;

/**
 * Purge soft-deleted objects past retention.
 * Serialized + rate-limited so concurrent admin hits cannot exhaust the DB pool.
 */
export async function purgeExpiredTrash(options?: { force?: boolean }) {
  if (purgeInFlight) {
    return purgeInFlight;
  }

  const now = Date.now();
  if (!options?.force && now - lastPurgeStartedAt < MIN_PURGE_INTERVAL_MS) {
    return { purged: 0, scanned: 0, skipped: true };
  }

  lastPurgeStartedAt = now;
  purgeInFlight = runPurge().finally(() => {
    purgeInFlight = null;
  });
  return purgeInFlight;
}

async function runPurge() {
  const policy = await getSystemPolicy();
  const defaultDays = policy.trashRetentionDays;
  const now = Date.now();

  const candidates = await db.storageObject.findMany({
    where: { status: ObjectStatus.DELETED, deletedAt: { not: null } },
    include: {
      bucket: { select: { ownerId: true, trashRetentionDays: true } },
    },
    take: PURGE_BATCH_SIZE,
    orderBy: { deletedAt: "asc" },
  });

  let purged = 0;

  for (const object of candidates) {
    if (!object.deletedAt) continue;
    const retentionDays = object.bucket.trashRetentionDays ?? defaultDays;
    const expiresAt = object.deletedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000;
    if (now < expiresAt) continue;

    await permanentlyDeleteObject({
      objectId: object.id,
      objectKey: object.objectKey,
      storageKey: object.storageKey,
      actorUserId: object.bucket.ownerId,
      ipAddress: null,
      userAgent: null,
    });
    purged += 1;
  }

  return { purged, scanned: candidates.length, skipped: false };
}
