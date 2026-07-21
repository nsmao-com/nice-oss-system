import { requireApiUser } from "@/lib/auth/guards";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { requireAccessibleObject } from "@/lib/permissions";
import { previewKindFor } from "@/lib/preview/detect";
import { buildDocxPreview, buildZipPreview } from "@/lib/preview/structured";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ objectId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const user = await requireApiUser(request, "read");
    const { objectId } = await params;
    const object = await requireAccessibleObject(objectId, user);
    const kind = previewKindFor(object.mimeType, object.originalName || object.objectKey);

    if (kind === "zip") {
      const payload = await buildZipPreview(object.storageKey, object.sizeBytes);
      return Response.json(payload);
    }

    if (kind === "docx") {
      const payload = await buildDocxPreview(object.storageKey, object.sizeBytes);
      return Response.json(payload);
    }

    throw new AppError("该文件类型无需结构化预览", 400, "PREVIEW_META_UNSUPPORTED");
  } catch (error) {
    return toErrorResponse(error);
  }
}
