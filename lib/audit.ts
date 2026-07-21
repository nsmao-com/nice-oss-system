import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { RequestContext } from "@/lib/http/request";

type AuditInput = {
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
  context?: RequestContext;
};

export function writeAudit(input: AuditInput) {
  return db.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      summary: input.summary,
      metadata: input.metadata,
      ipAddress: input.context?.ipAddress,
      userAgent: input.context?.userAgent,
    },
  });
}
