import { requireApiUser } from "@/lib/auth/guards";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleObject } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";
import { listObjectVersionsForObject, restoreObjectVersion } from "@/lib/versions";
import { z } from "zod";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ objectId: string }> };

const restoreSchema = z.object({
  versionId: z.string().uuid("版本 ID 无效"),
});

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const user = await requireApiUser(request, "read");
    const { objectId } = await params;
    await requireAccessibleObject(objectId, user);
    const versions = await listObjectVersionsForObject(objectId);
    return Response.json({
      versions: versions.map((item) => ({
        ...item,
        sizeBytes: item.sizeBytes.toString(),
      })),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { objectId } = await params;
    const input = restoreSchema.parse(await readJson<unknown>(request));
    const object = await restoreObjectVersion(objectId, input.versionId, user, context);
    return Response.json({ object: serializeObject(object) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
