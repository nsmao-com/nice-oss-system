import { requireApiAdmin } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import {
  defaultSystemPolicy,
  getSystemPolicy,
  saveSystemPolicy,
  systemPolicySchema,
} from "@/lib/system-policy";

export async function GET() {
  try {
    await requireApiAdmin();
    const policy = await getSystemPolicy();
    return Response.json({
      policy,
      defaults: defaultSystemPolicy(),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiAdmin();
    const context = getRequestContext(request);
    const input = systemPolicySchema.parse(await readJson<unknown>(request));

    if (input.requireSharePassword && !input.allowAnonymousShares) {
      // consistent: force password implies anonymous shares off
    }
    if (!input.allowAnonymousShares) {
      input.requireSharePassword = true;
    }

    if (input.maxUploadBytes > input.defaultUserQuotaBytes && input.defaultUserQuotaBytes > 0) {
      throw new AppError("单文件上限不应大于默认用户配额", 400, "INVALID_POLICY");
    }

    const policy = await saveSystemPolicy(input, admin.id);
    await writeAudit({
      actorUserId: admin.id,
      action: "admin.settings.update",
      resourceType: "system",
      resourceId: "system_policy",
      summary: "更新系统策略与限制",
      metadata: {
        maxUploadBytes: policy.maxUploadBytes,
        defaultUserQuotaBytes: policy.defaultUserQuotaBytes,
        maxBucketsPerUser: policy.maxBucketsPerUser,
        maxObjectsPerBucket: policy.maxObjectsPerBucket,
        maxActiveSharesPerUser: policy.maxActiveSharesPerUser,
        maintenanceMode: policy.maintenanceMode,
      },
      context,
    });

    return Response.json({ policy });
  } catch (error) {
    return toErrorResponse(error);
  }
}
