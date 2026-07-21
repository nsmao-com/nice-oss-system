import { randomToken } from "@/lib/security/crypto";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { assertSafeRemoteUrl } from "@/lib/security/ssrf";
import { webhookCreateSchema } from "@/lib/validations";

export async function GET(request: Request) {
  try {
    const user = await requireApiUser(request, "read");
    const webhooks = await db.webhook.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        lastTriggeredAt: true,
        lastStatus: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return Response.json({ webhooks });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const input = webhookCreateSchema.parse(await readJson<unknown>(request));
    await assertSafeRemoteUrl(input.url);
    const secret = input.secret ?? randomToken(32);

    const webhook = await db.$transaction(async (tx) => {
      const created = await tx.webhook.create({
        data: {
          ownerId: user.id,
          name: input.name,
          url: input.url,
          secret,
          events: input.events,
          isActive: input.isActive ?? true,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "webhook.create",
          resourceType: "webhook",
          resourceId: created.id,
          summary: `创建 Webhook：${created.name}`,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
      return created;
    });

    return Response.json(
      {
        webhook: {
          id: webhook.id,
          name: webhook.name,
          url: webhook.url,
          events: webhook.events,
          isActive: webhook.isActive,
          secret,
          createdAt: webhook.createdAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
