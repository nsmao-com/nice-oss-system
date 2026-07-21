import { BucketStatus, ObjectStatus } from "@/generated/prisma/enums";
import { requireApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, hasErrorCode, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext, readJson } from "@/lib/http/request";
import { requireAccessibleBucket } from "@/lib/permissions";
import { serializeObject } from "@/lib/serializers";
import { normalizeObjectKey, objectNameFromKey } from "@/lib/storage/keys";
import { createStorageKey, removeStoredObject, writeStoredBuffer } from "@/lib/storage";
import { normalizePrefix } from "@/lib/storage/prefix";
import { getSystemPolicy } from "@/lib/system-policy";
import { folderCreateSchema } from "@/lib/validations";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ bucketId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  let storageKey: string | null = null;

  try {
    assertSameOrigin(request);
    const user = await requireApiUser(request, "write");
    const context = getRequestContext(request);
    const { bucketId } = await params;
    const bucket = await requireAccessibleBucket(bucketId, user);
    if (bucket.status !== BucketStatus.ACTIVE) {
      throw new AppError("归档的存储桶不能创建文件夹", 409, "BUCKET_ARCHIVED");
    }

    const url = new URL(request.url);
    const prefix = normalizePrefix(url.searchParams.get("prefix"));
    const input = folderCreateSchema.parse(await readJson<unknown>(request));
    const objectKey = normalizeObjectKey(`${prefix}${input.name}/.keep`);

    const existing = await db.storageObject.findUnique({
      where: { bucketId_objectKey: { bucketId: bucket.id, objectKey } },
    });
    if (existing?.status === ObjectStatus.ACTIVE) {
      throw new AppError("文件夹已存在", 409, "FOLDER_EXISTS");
    }

    const policy = await getSystemPolicy();
    const uploadedStorageKey = createStorageKey(bucket.id);
    storageKey = uploadedStorageKey;
    const stored = await writeStoredBuffer(Buffer.alloc(0), uploadedStorageKey, policy.maxUploadBytes);

    const object = await db.$transaction(async (tx) => {
      if (existing) {
        await tx.storageObject.update({
          where: { id: existing.id },
          data: {
            uploadedById: user.id,
            storageKey: uploadedStorageKey,
            sizeBytes: stored.sizeBytes,
            mimeType: "application/x-directory",
            checksumSha256: stored.checksumSha256,
            etag: stored.etag,
            originalName: ".keep",
            status: ObjectStatus.ACTIVE,
            deletedAt: null,
          },
        });
        return tx.storageObject.findUniqueOrThrow({ where: { id: existing.id } });
      }

      return tx.storageObject.create({
        data: {
          bucketId: bucket.id,
          uploadedById: user.id,
          objectKey,
          originalName: ".keep",
          storageKey: uploadedStorageKey,
          sizeBytes: stored.sizeBytes,
          mimeType: "application/x-directory",
          checksumSha256: stored.checksumSha256,
          etag: stored.etag,
          status: ObjectStatus.ACTIVE,
        },
      });
    });

    await db.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "folder.create",
        resourceType: "object",
        resourceId: object.id,
        summary: `创建文件夹 ${prefix}${input.name}/`,
        metadata: { objectKey, folder: `${prefix}${input.name}/` },
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    storageKey = null;
    return Response.json(
      {
        folder: {
          name: input.name,
          prefix: `${prefix}${input.name}/`,
        },
        object: serializeObject(object),
      },
      { status: 201 },
    );
  } catch (error) {
    if (storageKey) await removeStoredObject(storageKey).catch(() => undefined);
    if (hasErrorCode(error, "P2002")) {
      return toErrorResponse(new AppError("文件夹已存在", 409, "FOLDER_EXISTS"));
    }
    return toErrorResponse(error);
  }
}
