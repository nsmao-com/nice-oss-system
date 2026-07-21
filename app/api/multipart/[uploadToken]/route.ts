import { requireApiUser } from "@/lib/auth/guards";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin } from "@/lib/http/request";
import { abortMultipartUpload } from "@/lib/multipart";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ uploadToken: string }> };

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const { uploadToken } = await params;
    const result = await abortMultipartUpload(uploadToken, user);
    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
