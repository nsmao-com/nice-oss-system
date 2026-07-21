import sharp from "sharp";

import { AppError } from "@/lib/http/errors";

/** Cap in-memory sharp work to avoid Node heap spikes on huge images. */
export const MAX_IMAGE_TRANSFORM_BYTES = 25 * 1024 * 1024;

export type ImageTransformOptions = {
  width?: number | null;
  height?: number | null;
  quality?: number | null;
};

export function assertImageTransformSize(sizeBytes: number | bigint) {
  const size = typeof sizeBytes === "bigint" ? Number(sizeBytes) : sizeBytes;
  if (!Number.isFinite(size) || size <= 0) return;
  if (size > MAX_IMAGE_TRANSFORM_BYTES) {
    throw new AppError("图片过大，无法在线处理，请直接下载原图", 413, "IMAGE_TOO_LARGE");
  }
}

export function parseImageTransform(searchParams: URLSearchParams): ImageTransformOptions {
  const width = searchParams.get("w") ? Number(searchParams.get("w")) : null;
  const height = searchParams.get("h") ? Number(searchParams.get("h")) : null;
  const quality = searchParams.get("q") ? Number(searchParams.get("q")) : null;

  if (width != null && (!Number.isFinite(width) || width < 1 || width > 4096)) {
    throw new AppError("宽度参数无效", 400, "INVALID_IMAGE_WIDTH");
  }
  if (height != null && (!Number.isFinite(height) || height < 1 || height > 4096)) {
    throw new AppError("高度参数无效", 400, "INVALID_IMAGE_HEIGHT");
  }
  if (quality != null && (!Number.isFinite(quality) || quality < 1 || quality > 100)) {
    throw new AppError("质量参数无效", 400, "INVALID_IMAGE_QUALITY");
  }

  return { width, height, quality };
}

export function isTransformableImage(mimeType: string) {
  return /^(image\/(jpeg|jpg|png|webp|gif|avif))$/i.test(mimeType);
}

export async function transformImageBuffer(
  input: Buffer,
  mimeType: string,
  options: ImageTransformOptions,
) {
  if (!options.width && !options.height && !options.quality) {
    return { buffer: input, mimeType };
  }

  let pipeline = sharp(input, { failOn: "none" }).rotate();
  if (options.width || options.height) {
    pipeline = pipeline.resize({
      width: options.width || undefined,
      height: options.height || undefined,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  const quality = options.quality ?? 82;
  const lower = mimeType.toLowerCase();
  if (lower.includes("png")) {
    return { buffer: await pipeline.png({ quality }).toBuffer(), mimeType: "image/png" };
  }
  if (lower.includes("webp")) {
    return { buffer: await pipeline.webp({ quality }).toBuffer(), mimeType: "image/webp" };
  }
  if (lower.includes("avif")) {
    return { buffer: await pipeline.avif({ quality }).toBuffer(), mimeType: "image/avif" };
  }
  return { buffer: await pipeline.jpeg({ quality, mozjpeg: true }).toBuffer(), mimeType: "image/jpeg" };
}
