import { requireSessionApiUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError, toErrorResponse } from "@/lib/http/errors";
import { assertSameOrigin, getRequestContext } from "@/lib/http/request";
import { assertUploadContentSafe, throwIfUnsafe } from "@/lib/security/file-inspect";
import { readStoredBuffer, removeStoredObject, writeStoredBuffer } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function extensionForMime(mime: string) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  return "jpg";
}

function avatarStorageKey(userId: string, mime: string) {
  return `avatars/${userId}.${extensionForMime(mime)}`;
}

export async function GET() {
  try {
    const user = await requireSessionApiUser();
    if (!user.avatarKey) {
      throw new AppError("尚未设置头像", 404, "AVATAR_NOT_FOUND");
    }
    const buffer = await readStoredBuffer(user.avatarKey);
    const ext = user.avatarKey.split(".").pop()?.toLowerCase();
    const mime =
      ext === "png"
        ? "image/png"
        : ext === "webp"
          ? "image/webp"
          : ext === "gif"
            ? "image/gif"
            : "image/jpeg";
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, max-age=300",
        "Content-Length": String(buffer.byteLength),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionApiUser();
    const context = getRequestContext(request);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new AppError("请选择图片文件", 400, "AVATAR_REQUIRED");
    }
    const mime = (file.type || "").toLowerCase();
    if (!ALLOWED_MIME.has(mime)) {
      throw new AppError("仅支持 JPG / PNG / WebP / GIF", 400, "AVATAR_TYPE");
    }
    if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
      throw new AppError("头像需小于 2 MB", 413, "AVATAR_TOO_LARGE");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    throwIfUnsafe(
      assertUploadContentSafe({
        head: buffer.subarray(0, Math.min(buffer.byteLength, 64 * 1024)),
        fileName: file.name || `avatar.${extensionForMime(mime)}`,
        objectKey: `avatar.${extensionForMime(mime)}`,
        mimeType: mime,
        enableMagicCheck: true,
        enableHeuristicScan: true,
      }),
    );
    const nextKey = avatarStorageKey(user.id, mime);
    const previousKey = user.avatarKey;

    await writeStoredBuffer(buffer, nextKey, MAX_AVATAR_BYTES);
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { avatarKey: nextKey },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "account.avatar.upload",
          resourceType: "user",
          resourceId: user.id,
          summary: "上传头像",
          metadata: { avatarKey: nextKey, sizeBytes: buffer.byteLength, mimeType: mime },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });

    if (previousKey && previousKey !== nextKey) {
      await removeStoredObject(previousKey).catch(() => undefined);
    }

    return Response.json({
      ok: true,
      avatarUrl: `/api/account/avatar?v=${Date.now()}`,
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
    if (!user.avatarKey) {
      return Response.json({ ok: true });
    }
    const previousKey = user.avatarKey;
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { avatarKey: null },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "account.avatar.delete",
          resourceType: "user",
          resourceId: user.id,
          summary: "删除头像",
          metadata: { avatarKey: previousKey },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      });
    });
    await removeStoredObject(previousKey).catch(() => undefined);
    return Response.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
