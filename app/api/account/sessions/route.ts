import { requireSessionApiUser } from "@/lib/auth/guards";
import {
  getCurrentSessionId,
  listUserSessions,
  revokeOtherUserSessions,
  revokeUserSession,
} from "@/lib/auth/session";
import { writeAudit } from "@/lib/audit";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";

function serializeSession(
  session: {
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: Date;
    lastSeenAt: Date;
    expiresAt: Date;
  },
  currentSessionId: string | null,
) {
  return {
    id: session.id,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    current: currentSessionId === session.id,
  };
}

export async function GET() {
  try {
    const user = await requireSessionApiUser();
    const currentSessionId = await getCurrentSessionId();
    const sessions = await listUserSessions(user.id);
    return Response.json({
      sessions: sessions.map((session) => serializeSession(session, currentSessionId)),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionApiUser();
    const context = getRequestContext(request);
    const currentSessionId = await getCurrentSessionId();
    if (!currentSessionId) {
      throw new AppError("请先登录", 401, "UNAUTHORIZED");
    }

    const url = new URL(request.url);
    const targetId = url.searchParams.get("sessionId");
    const revokeOthers = url.searchParams.get("others") === "1";

    if (revokeOthers) {
      const result = await revokeOtherUserSessions(user.id, currentSessionId);
      await writeAudit({
        actorUserId: user.id,
        action: "account.session.revoke_others",
        resourceType: "session",
        resourceId: currentSessionId,
        summary: `撤销其他 ${result.count} 个会话`,
        metadata: { revoked: result.count },
        context,
      });
      return Response.json({ success: true, revoked: result.count });
    }

    if (!targetId) {
      throw new AppError("请指定要撤销的会话", 400, "SESSION_ID_REQUIRED");
    }
    if (targetId === currentSessionId) {
      throw new AppError("不能撤销当前会话，请使用退出登录", 400, "CANNOT_REVOKE_CURRENT");
    }

    const result = await revokeUserSession(user.id, targetId);
    if (result.count === 0) {
      throw new AppError("会话不存在或已失效", 404, "SESSION_NOT_FOUND");
    }

    await writeAudit({
      actorUserId: user.id,
      action: "account.session.revoke",
      resourceType: "session",
      resourceId: targetId,
      summary: "撤销单个登录会话",
      context,
    });

    return Response.json({ success: true, revoked: 1 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
