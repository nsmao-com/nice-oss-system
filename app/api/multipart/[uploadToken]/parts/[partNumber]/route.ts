import { requireApiUser } from "@/lib/auth/guards";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin } from "@/lib/http/request";
import { uploadMultipartPart } from "@/lib/multipart";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ uploadToken: string; partNumber: string }> };

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const { uploadToken, partNumber: partNumberRaw } = await params;
    const partNumber = Number(partNumberRaw);
    const result = await uploadMultipartPart(uploadToken, user, partNumber, request.body);
    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
