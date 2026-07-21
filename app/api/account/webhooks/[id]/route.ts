import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { assertSafeRemoteUrl } from "@/lib/security/ssrf";
import { webhookUpdateSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { id } = await params;
    const input = webhookUpdateSchema.parse(await readJson<unknown>(request));

    const existing = await db.webhook.findFirst({ where: { id, ownerId: user.id } });
    if (!existing) throw new AppError("Webhook 不存在", 404, "WEBHOOK_NOT_FOUND");
    if (input.url) await assertSafeRemoteUrl(input.url);

    const webhook = await db.$transaction(async (tx) => {
      const updated = await tx.webhook.update({
        where: { id: existing.id },
        data: input,
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "webhook.update",
          resourceType: "webhook",
          resourceId: updated.id,
          summary: `更新 Webhook：${updated.name}`,
          metadata: input,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return updated;
    });

    return Response.json({
      webhook: {
        id: webhook.id,
        name: webhook.name,
        url: webhook.url,
        events: webhook.events,
        isActive: webhook.isActive,
        lastTriggeredAt: webhook.lastTriggeredAt,
        lastStatus: webhook.lastStatus,
        updatedAt: webhook.updatedAt,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { id } = await params;

    const existing = await db.webhook.findFirst({ where: { id, ownerId: user.id } });
    if (!existing) throw new AppError("Webhook 不存在", 404, "WEBHOOK_NOT_FOUND");

    await db.$transaction(async (tx) => {
      await tx.webhook.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "webhook.delete",
          resourceType: "webhook",
          resourceId: existing.id,
          summary: `删除 Webhook：${existing.name}`,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });

    return Response.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
