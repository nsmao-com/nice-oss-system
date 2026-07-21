import JSZip from "jszip";
import mammoth from "mammoth";

import { AppError } from "@/lib/http/errors";
import { sanitizePreviewHtml } from "@/lib/security/html-sanitize";
import { readStoredBuffer } from "@/lib/storage";

export const ZIP_PREVIEW_MAX_BYTES = 100 * 1024 * 1024;
export const DOCX_PREVIEW_MAX_BYTES = 20 * 1024 * 1024;
export const ZIP_PREVIEW_MAX_ENTRIES = 800;
const DOCX_IMAGE_BASE64_MAX = 180_000;

export type ZipPreviewEntry = {
  name: string;
  isDir: boolean;
  size: number;
  compressedSize: number | null;
  date: string | null;
};

export type ZipPreviewPayload = {
  kind: "zip";
  entryCount: number;
  truncated: boolean;
  totalUncompressedBytes: number;
  entries: ZipPreviewEntry[];
};

export type DocxPreviewPayload = {
  kind: "docx";
  html: string;
  warnings: string[];
};

function zipEntrySizes(file: JSZip.JSZipObject) {
  const data = (file as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
  return {
    size: typeof data?.uncompressedSize === "number" ? data.uncompressedSize : 0,
    compressedSize: typeof data?.compressedSize === "number" ? data.compressedSize : null,
  };
}

function assertPreviewSize(sizeBytes: bigint | number, maxBytes: number, label: string) {
  const size = typeof sizeBytes === "bigint" ? Number(sizeBytes) : sizeBytes;
  if (!Number.isFinite(size) || size < 0) {
    throw new AppError("无法读取对象大小", 400, "INVALID_OBJECT_SIZE");
  }
  if (size > maxBytes) {
    throw new AppError(
      `${label}过大（超过 ${Math.round(maxBytes / (1024 * 1024))} MB），请下载后查看`,
      413,
      "PREVIEW_TOO_LARGE",
    );
  }
}

export async function buildZipPreview(storageKey: string, sizeBytes: bigint | number): Promise<ZipPreviewPayload> {
  assertPreviewSize(sizeBytes, ZIP_PREVIEW_MAX_BYTES, "压缩包");
  const buffer = await readStoredBuffer(storageKey);

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { createFolders: true });
  } catch {
    throw new AppError("无法解析 ZIP 文件，可能已损坏或加密", 400, "ZIP_PARSE_FAILED");
  }

  const entries: ZipPreviewEntry[] = [];
  let totalUncompressedBytes = 0;
  let truncated = false;

  const names = Object.keys(zip.files).sort((a, b) => a.localeCompare(b, "zh-CN"));
  for (const name of names) {
    const file = zip.files[name];
    if (!file) continue;
    const { size, compressedSize } = zipEntrySizes(file);
    if (!file.dir) totalUncompressedBytes += size;

    if (entries.length >= ZIP_PREVIEW_MAX_ENTRIES) {
      truncated = true;
      continue;
    }

    entries.push({
      name,
      isDir: Boolean(file.dir),
      size: file.dir ? 0 : size,
      compressedSize: file.dir ? null : compressedSize,
      date: file.date instanceof Date && !Number.isNaN(file.date.getTime()) ? file.date.toISOString() : null,
    });
  }

  return {
    kind: "zip",
    entryCount: names.length,
    truncated,
    totalUncompressedBytes,
    entries,
  };
}

export async function buildDocxPreview(storageKey: string, sizeBytes: bigint | number): Promise<DocxPreviewPayload> {
  assertPreviewSize(sizeBytes, DOCX_PREVIEW_MAX_BYTES, "Word 文档");
  const buffer = await readStoredBuffer(storageKey);

  try {
    const result = await mammoth.convertToHtml(
      { buffer },
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          const contentType = image.contentType || "image/png";
          const base64 = await image.readAsBase64String();
          if (base64.length > DOCX_IMAGE_BASE64_MAX) {
            return { src: "", alt: "[图片过大，预览已省略]" };
          }
          return {
            src: `data:${contentType};base64,${base64}`,
            alt: "文档图片",
          };
        }),
      },
    );

    return {
      kind: "docx",
      html: sanitizePreviewHtml(result.value || "<p>（文档无内容）</p>"),
      warnings: result.messages
        .filter((message) => message.type === "warning" || message.type === "error")
        .map((message) => message.message)
        .slice(0, 8),
    };
  } catch {
    throw new AppError("无法解析 Word 文档，请确认是 .docx 格式", 400, "DOCX_PARSE_FAILED");
  }
}
