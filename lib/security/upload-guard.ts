import { AppError } from "@/lib/http/errors";
import { assertUploadContentSafe, throwIfUnsafe } from "@/lib/security/file-inspect";
import { assertVirusClean } from "@/lib/security/virus-scan";
import {
  assertUploadAllowedByPolicy,
  type SystemPolicy,
} from "@/lib/system-policy";
import { readStoredHead } from "@/lib/storage";

const INSPECT_HEAD_BYTES = 64 * 1024;
/** Full ClamAV scan only when file is under this size (avoid huge memory spikes). */
const CLAMAV_FULL_SCAN_LIMIT = 32 * 1024 * 1024;

export function assertPolicyOrThrow(
  policy: SystemPolicy,
  input: { fileName: string; objectKey: string; mimeType: string; sizeBytes?: number | null },
) {
  const check = assertUploadAllowedByPolicy(policy, input);
  if (!check.ok) {
    throw new AppError(
      check.message,
      check.code === "UPLOAD_TOO_LARGE" ? 413 : 403,
      check.code,
    );
  }
}

/**
 * Inspect uploaded bytes (buffer or already-stored object) against policy security flags.
 */
export async function assertUploadedPayloadSafe(input: {
  policy: SystemPolicy;
  fileName: string;
  objectKey: string;
  mimeType: string;
  /** Prefer buffer when already in memory. */
  buffer?: Buffer;
  /** Or read head from storage after write. */
  storageKey?: string;
}) {
  const needsInspect =
    input.policy.enableMagicByteCheck ||
    input.policy.enableHeuristicMalwareScan ||
    input.policy.enableVirusScan;

  if (!needsInspect) return;

  let head: Buffer;
  let fullForVirus: Buffer | null = null;

  if (input.buffer) {
    head = input.buffer.subarray(0, Math.min(input.buffer.byteLength, INSPECT_HEAD_BYTES));
    if (input.policy.enableVirusScan && input.buffer.byteLength <= CLAMAV_FULL_SCAN_LIMIT) {
      fullForVirus = input.buffer;
    }
  } else if (input.storageKey) {
    head = await readStoredHead(input.storageKey, INSPECT_HEAD_BYTES);
    if (input.policy.enableVirusScan) {
      // For large objects only scan the head via ClamAV (signature often in header).
      fullForVirus = head;
    }
  } else {
    throw new AppError("缺少上传内容用于安全检查", 500, "UPLOAD_INSPECT_MISSING");
  }

  throwIfUnsafe(
    assertUploadContentSafe({
      head,
      fileName: input.fileName,
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      enableMagicCheck: input.policy.enableMagicByteCheck,
      enableHeuristicScan: input.policy.enableHeuristicMalwareScan,
    }),
  );

  if (input.policy.enableVirusScan && fullForVirus) {
    await assertVirusClean(fullForVirus);
  }
}
