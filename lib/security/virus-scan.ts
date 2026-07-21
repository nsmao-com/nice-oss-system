import net from "node:net";

import { env } from "@/lib/env";
import { AppError } from "@/lib/http/errors";

/**
 * Optional ClamAV (clamd INSTREAM) scan.
 * Configure OSS_CLAMAV_HOST / OSS_CLAMAV_PORT to enable.
 */
export async function scanBufferWithClamav(buffer: Buffer) {
  if (!env.clamavHost) {
    return { ok: false as const, message: "已启用病毒扫描，但未配置 OSS_CLAMAV_HOST", code: "VIRUS_SCAN_NOT_CONFIGURED" };
  }

  const host = env.clamavHost;
  const port = env.clamavPort;

  return new Promise<{ ok: true; skipped?: false } | { ok: false; message: string; code: string }>((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    let response = "";

    const finish = (result: { ok: true; skipped?: false } | { ok: false; message: string; code: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(15_000);
    socket.on("timeout", () => finish({ ok: false, message: "病毒扫描超时", code: "VIRUS_SCAN_TIMEOUT" }));
    socket.on("error", () => finish({ ok: false, message: "病毒扫描服务不可用", code: "VIRUS_SCAN_UNAVAILABLE" }));
    socket.on("data", (chunk) => {
      response += chunk.toString("utf8");
    });
    socket.on("end", () => {
      const text = response.trim();
      if (!text) {
        finish({ ok: false, message: "病毒扫描无响应", code: "VIRUS_SCAN_EMPTY" });
        return;
      }
      if (/OK$/i.test(text) || text.includes("stream: OK")) {
        finish({ ok: true });
        return;
      }
      if (/FOUND/i.test(text)) {
        finish({ ok: false, message: `检测到恶意内容：${text}`, code: "VIRUS_DETECTED" });
        return;
      }
      finish({ ok: false, message: `病毒扫描异常：${text}`, code: "VIRUS_SCAN_ERROR" });
    });

    socket.on("connect", () => {
      // zINSTREAM\0 + chunk(s) + zero chunk
      const header = Buffer.from("zINSTREAM\0");
      const size = Buffer.alloc(4);
      size.writeUInt32BE(buffer.byteLength, 0);
      const end = Buffer.alloc(4);
      end.writeUInt32BE(0, 0);
      socket.write(Buffer.concat([header, size, buffer, end]));
    });
  });
}

export async function assertVirusClean(buffer: Buffer) {
  const result = await scanBufferWithClamav(buffer);
  if (!result.ok) {
    const status =
      result.code === "VIRUS_SCAN_NOT_CONFIGURED" || result.code === "VIRUS_SCAN_UNAVAILABLE"
        ? 503
        : 403;
    throw new AppError(result.message, status, result.code);
  }
  return result;
}
