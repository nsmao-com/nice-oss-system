export type PreviewKind =
  | "image"
  | "pdf"
  | "text"
  | "audio"
  | "video"
  | "zip"
  | "docx"
  | "office-unsupported";

const TEXT_EXTENSIONS = new Set([
  "txt",
  "log",
  "md",
  "markdown",
  "csv",
  "tsv",
  "json",
  "jsonl",
  "xml",
  "yml",
  "yaml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "gitignore",
  "dockerignore",
  "editorconfig",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "mts",
  "cts",
  "css",
  "scss",
  "less",
  "html",
  "htm",
  "vue",
  "svelte",
  "py",
  "go",
  "rs",
  "java",
  "kt",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "php",
  "rb",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "bat",
  "cmd",
  "sql",
  "graphql",
  "gql",
  "r",
  "swift",
  "dart",
  "lua",
  "pl",
  "pm",
]);

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "avif",
  "bmp",
  "svg",
  "ico",
]);

const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "opus"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "ogv", "mov", "m4v"]);
const ZIP_EXTENSIONS = new Set(["zip"]);
const PDF_EXTENSIONS = new Set(["pdf"]);
const DOCX_EXTENSIONS = new Set(["docx"]);
const OFFICE_UNSUPPORTED_EXTENSIONS = new Set(["doc", "dot", "xls", "xlsx", "ppt", "pptx", "rtf"]);

function extensionOf(fileName: string) {
  const base = fileName.trim().split(/[\\/]/).pop() || "";
  const lower = base.toLowerCase();
  if (!lower.includes(".")) return "";
  return lower.slice(lower.lastIndexOf(".") + 1);
}

/**
 * Detect in-browser / structured preview kind from MIME + file name.
 * Extension fallback matters because many uploads arrive as application/octet-stream.
 */
export function previewKindFor(mimeType: string, fileName = ""): PreviewKind | null {
  const mime = mimeType.toLowerCase().trim();
  const ext = extensionOf(fileName);

  if (mime.startsWith("image/") || IMAGE_EXTENSIONS.has(ext)) return "image";
  if (mime === "application/pdf" || PDF_EXTENSIONS.has(ext)) return "pdf";

  if (mime.startsWith("video/") || VIDEO_EXTENSIONS.has(ext)) return "video";
  if (mime.startsWith("audio/") || AUDIO_EXTENSIONS.has(ext)) return "audio";

  if (
    mime === "application/zip" ||
    mime === "application/x-zip-compressed" ||
    mime === "multipart/x-zip" ||
    ZIP_EXTENSIONS.has(ext)
  ) {
    return "zip";
  }

  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    DOCX_EXTENSIONS.has(ext)
  ) {
    return "docx";
  }

  if (
    OFFICE_UNSUPPORTED_EXTENSIONS.has(ext) ||
    mime.includes("msword") ||
    mime.includes("officedocument.spreadsheetml") ||
    mime.includes("officedocument.presentationml") ||
    mime === "application/rtf" ||
    mime === "text/rtf"
  ) {
    return "office-unsupported";
  }

  if (
    mime.startsWith("text/") ||
    mime.includes("json") ||
    mime.includes("xml") ||
    mime.includes("yaml") ||
    mime.includes("javascript") ||
    mime.includes("typescript") ||
    mime === "application/sql" ||
    mime === "application/x-sh" ||
    mime === "application/x-httpd-php" ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return "text";
  }

  return null;
}

/** @deprecated Use previewKindFor(mime, fileName) */
export function previewKindForMime(mimeType: string, fileName = "") {
  return previewKindFor(mimeType, fileName);
}

export function previewKindLabel(kind: PreviewKind) {
  switch (kind) {
    case "image":
      return "图片";
    case "pdf":
      return "PDF";
    case "text":
      return "文本";
    case "audio":
      return "音频";
    case "video":
      return "视频";
    case "zip":
      return "压缩包";
    case "docx":
      return "Word";
    case "office-unsupported":
      return "Office";
    default:
      return "文件";
  }
}
