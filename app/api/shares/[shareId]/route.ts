import { ShareType } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { requireAccessibleShare } from "@/lib/permissions";

type RouteContext = { params: Promise<{ shareId: string }> };

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "share");
    const context = getRequestContext(request);
    const { shareId } = await params;
    const current = await requireAccessibleShare(shareId, user);

    const share = await db.$transaction(async (tx) => {
      const updated = await tx.shareLink.update({
        where: { id: current.id },
        data: { isActive: false },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "share.revoke",
          resourceType: "share",
          resourceId: current.id,
          summary:
            current.shareType === ShareType.PREFIX
              ? `撤销目录 ${current.prefix ?? ""} 的外链`
              : `撤销对象 ${current.object?.objectKey ?? ""} 的外链`,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return updated;
    });

    return Response.json({ share: { id: share.id, isActive: share.isActive } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
