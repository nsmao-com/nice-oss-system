import { getCurrentUser, destroyCurrentSession } from "@/lib/auth/session";
import { writeAudit } from "@/lib/audit";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, context] = await Promise.all([
      getCurrentUser(),
      Promise.resolve(getRequestContext(request)),
    ]);

    await destroyCurrentSession();

    if (user) {
      await writeAudit({
        actorUserId: user.id,
        action: "auth.logout",
        resourceType: "user",
        resourceId: user.id,
        summary: "账号退出登录",
        context,
      });
    }

    return Response.json({ success: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
