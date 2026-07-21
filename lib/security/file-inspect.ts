import { AppError } from "@/lib/http/errors";
import { extensionOfName } from "@/lib/system-policy";

type MagicRule = {
  extensions: string[];
  mimePrefixes: string[];
  test: (buffer: Buffer) => boolean;
};

const MAGIC_RULES: MagicRule[] = [
  {
    extensions: [".png"],
    mimePrefixes: ["image/png"],
    test: (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    extensions: [".jpg", ".jpeg"],
    mimePrefixes: ["image/jpeg"],
    test: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  },
  {
    extensions: [".gif"],
    mimePrefixes: ["image/gif"],
    test: (buffer) => buffer.length >= 6 && (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a"),
  },
  {
    extensions: [".webp"],
    mimePrefixes: ["image/webp"],
    test: (buffer) =>
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP",
  },
  {
    extensions: [".pdf"],
    mimePrefixes: ["application/pdf"],
    test: (buffer) => buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-",
  },
  {
    extensions: [".zip", ".docx", ".xlsx", ".pptx", ".apk", ".jar"],
    mimePrefixes: [
      "application/zip",
      "application/x-zip-compressed",
      "application/vnd.openxmlformats-officedocument",
      "application/java-archive",
      "application/vnd.android.package-archive",
    ],
    test: (buffer) => buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07),
  },
  {
    extensions: [".gz", ".tgz"],
    mimePrefixes: ["application/gzip", "application/x-gzip"],
    test: (buffer) => buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b,
  },
  {
    extensions: [".7z"],
    mimePrefixes: ["application/x-7z-compressed"],
    test: (buffer) => buffer.length >= 6 && buffer.subarray(0, 6).equals(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])),
  },
];

const DANGEROUS_EXECUTABLE = [
  {
    name: "Windows PE",
    test: (buffer: Buffer) => buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a,
  },
  {
    name: "ELF",
    test: (buffer: Buffer) => buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46])),
  },
  {
    name: "Mach-O",
    test: (buffer: Buffer) =>
      buffer.length >= 4 &&
      (buffer.subarray(0, 4).equals(Buffer.from([0xfe, 0xed, 0xfa, 0xce])) ||
        buffer.subarray(0, 4).equals(Buffer.from([0xfe, 0xed, 0xfa, 0xcf])) ||
        buffer.subarray(0, 4).equals(Buffer.from([0xcf, 0xfa, 0xed, 0xfe])) ||
        buffer.subarray(0, 4).equals(Buffer.from([0xce, 0xfa, 0xed, 0xfe]))),
  },
];

const SCRIPT_MARKERS = [
  "<?php",
  "<script",
  "#!/bin/",
  "#!/usr/bin/",
  "powershell",
  "cmd.exe",
  "CreateObject(",
  "WScript.Shell",
];

export function detectDangerousPayload(head: Buffer) {
  for (const rule of DANGEROUS_EXECUTABLE) {
    if (rule.test(head)) {
      return { ok: false as const, message: `检测到可执行文件特征（${rule.name}），已拒绝上传`, code: "MALWARE_SIGNATURE" };
    }
  }

  const sample = head.subarray(0, Math.min(head.length, 8192)).toString("utf8").toLowerCase();
  for (const marker of SCRIPT_MARKERS) {
    if (sample.includes(marker.toLowerCase())) {
      return { ok: false as const, message: `检测到可疑脚本内容（${marker}），已拒绝上传`, code: "MALWARE_SIGNATURE" };
    }
  }

  return { ok: true as const };
}

export function assertMagicMatchesMeta(input: {
  head: Buffer;
  fileName: string;
  objectKey: string;
  mimeType: string;
}) {
  const ext = extensionOfName(input.fileName) || extensionOfName(input.objectKey);
  const mime = input.mimeType.toLowerCase().split(";")[0].trim();
  if (!ext && (!mime || mime === "application/octet-stream")) {
    return { ok: true as const };
  }

  const matchedRule = MAGIC_RULES.find((rule) => rule.test(input.head));
  if (!matchedRule) {
    // Unknown binary is allowed unless extension claims a known typed format.
    const claimed = MAGIC_RULES.find(
      (rule) => (ext && rule.extensions.includes(ext)) || rule.mimePrefixes.some((prefix) => mime === prefix || mime.startsWith(prefix)),
    );
    if (claimed) {
      return {
        ok: false as const,
        message: `文件内容与声明类型不符（期望 ${ext || mime}）`,
        code: "MAGIC_MISMATCH",
      };
    }
    return { ok: true as const };
  }

  const extOk = !ext || matchedRule.extensions.includes(ext);
  const mimeOk =
    !mime ||
    mime === "application/octet-stream" ||
    matchedRule.mimePrefixes.some((prefix) => mime === prefix || mime.startsWith(prefix));

  if (!extOk || !mimeOk) {
    return {
      ok: false as const,
      message: "文件内容与扩展名/MIME 不一致，可能存在伪装上传",
      code: "MAGIC_MISMATCH",
    };
  }

  return { ok: true as const };
}

export function assertUploadContentSafe(input: {
  head: Buffer;
  fileName: string;
  objectKey: string;
  mimeType: string;
  enableMagicCheck: boolean;
  enableHeuristicScan: boolean;
}) {
  if (input.enableHeuristicScan) {
    const danger = detectDangerousPayload(input.head);
    if (!danger.ok) return danger;
  }

  if (input.enableMagicCheck) {
    const magic = assertMagicMatchesMeta(input);
    if (!magic.ok) return magic;
  }

  return { ok: true as const };
}

export function throwIfUnsafe(result: { ok: true } | { ok: false; message: string; code: string }) {
  if (!result.ok) {
    throw new AppError(result.message, 403, result.code);
  }
}
