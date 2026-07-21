import path from "node:path";

import { AppError } from "@/lib/http/errors";

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export function normalizeObjectKey(value: string) {
  const parts = value
    .replaceAll("\\", "/")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);

  if (!parts.length || parts.some((part) => part === "." || part === "..")) {
    throw new AppError("对象路径无效", 400, "INVALID_OBJECT_KEY");
  }

  const key = parts.join("/");
  if (key.length > 512 || CONTROL_CHARACTERS.test(key)) {
    throw new AppError("对象路径过长或包含无效字符", 400, "INVALID_OBJECT_KEY");
  }

  return key;
}

export function objectNameFromKey(key: string) {
  return path.posix.basename(key).slice(0, 255);
}

export function contentDisposition(fileName: string) {
  const safeName = fileName.replace(/[\r\n"]/g, "_");
  const fallback = safeName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "download";
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}

export function contentDispositionInline(fileName: string) {
  const safeName = fileName.replace(/[\r\n"]/g, "_");
  const fallback = safeName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "preview";
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}
