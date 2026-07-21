import { createHmac } from "node:crypto";

import { db } from "@/lib/db";
import { assertSafeRemoteUrl } from "@/lib/security/ssrf";

export const WEBHOOK_EVENTS = [
  "object.upload",
  "object.delete",
  "object.purge",
  "share.create",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

function parseWebhookEvents(value: unknown): WebhookEvent[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is WebhookEvent =>
    WEBHOOK_EVENTS.includes(item as WebhookEvent),
  );
}

export function dispatchWebhook(
  ownerId: string,
  event: WebhookEvent,
  payload: Record<string, unknown>,
) {
  void (async () => {
    try {
      const hooks = await db.webhook.findMany({
        where: { ownerId, isActive: true },
      });

      const body = JSON.stringify({
        event,
        payload,
        timestamp: new Date().toISOString(),
      });

      // Sequential delivery keeps DB + outbound sockets bounded under load.
      for (const hook of hooks) {
        const events = parseWebhookEvents(hook.events);
        if (!events.includes(event)) continue;

        const signature = createHmac("sha256", hook.secret).update(body).digest("hex");
        let lastStatus = "error";
        try {
          await assertSafeRemoteUrl(hook.url);
          const response = await fetch(hook.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Nice-Signature": signature,
              "X-Nice-Event": event,
            },
            body,
            signal: AbortSignal.timeout(8_000),
            redirect: "manual",
          });
          lastStatus = String(response.status);
        } catch {
          lastStatus = "error";
        }

        await db.webhook
          .update({
            where: { id: hook.id },
            data: { lastTriggeredAt: new Date(), lastStatus },
          })
          .catch(() => undefined);
      }
    } catch {
      // fire-and-forget
    }
  })();
}
