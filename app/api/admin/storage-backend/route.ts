import { requireApiAdmin } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import {
  STORAGE_PRESETS,
  describeStorageLocation,
  getStorageBackend,
  saveStorageBackend,
  storageBackendSchema,
  toPublicStorageBackend,
} from "@/lib/storage/backend-config";

export async function GET() {
  try {
    await requireApiAdmin();
    const backend = await getStorageBackend();
    return Response.json({
      backend: toPublicStorageBackend(backend),
      location: describeStorageLocation(backend),
      presets: STORAGE_PRESETS,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiAdmin();
    const context = getRequestContext(request);
    const raw = await readJson<unknown>(request);
    const parsed = storageBackendSchema.parse(raw);

    // Empty secret means keep existing.
    if (parsed.provider === "s3" && !parsed.s3.secretAccessKey.trim()) {
      const current = await getStorageBackend();
      parsed.s3.secretAccessKey = current.s3.secretAccessKey;
    }

    const preset = STORAGE_PRESETS.find((item) => item.id === parsed.preset);
    if (preset) {
      parsed.provider = preset.provider;
      if (!parsed.displayName.trim()) {
        parsed.displayName = preset.label;
      }
    }

    const backend = await saveStorageBackend(parsed, admin.id);
    await writeAudit({
      actorUserId: admin.id,
      action: "admin.storage_backend.update",
      resourceType: "system",
      resourceId: "storage_backend",
      summary: `更新存储后端为 ${backend.displayName}`,
      metadata: {
        provider: backend.provider,
        preset: backend.preset,
        endpoint: backend.provider === "s3" ? backend.s3.endpoint : undefined,
        bucket: backend.provider === "s3" ? backend.s3.bucket : undefined,
      },
      context,
    });

    return Response.json({
      backend: toPublicStorageBackend(backend),
      location: describeStorageLocation(backend),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
