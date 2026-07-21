import { requireApiAdmin } from "@/lib/auth/guards";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { purgeExpiredTrash } from "@/lib/lifecycle";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireApiAdmin(request);
    getRequestContext(request);
    const result = await purgeExpiredTrash({ force: true });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return toErrorResponse(error);
  }
}
