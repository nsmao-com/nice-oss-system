export const SHARE_EXPIRY_OPTIONS = [
  { id: "never", label: "不过期" },
  { id: "1d", label: "1 天后" },
  { id: "7d", label: "7 天后" },
  { id: "30d", label: "30 天后" },
  { id: "90d", label: "90 天后" },
] as const;

export const SHARE_DOWNLOAD_OPTIONS = [
  { id: "unlimited", label: "不限制次数" },
  { id: "1", label: "1 次" },
  { id: "5", label: "5 次" },
  { id: "10", label: "10 次" },
  { id: "50", label: "50 次" },
  { id: "100", label: "100 次" },
] as const;

export function shareExpiryToIso(key: string): string | null {
  if (key === "never") return null;
  const days = Number(key.replace("d", ""));
  if (!Number.isFinite(days) || days <= 0) return null;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function buildSharePayload(options: {
  label: string;
  passwordEnabled: boolean;
  password: string;
  expiryKey: string;
  downloadKey: string;
  allowedIpsText?: string;
}) {
  const allowedIps = (options.allowedIpsText || "")
    .split(/[\n,，\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    label: options.label.trim() || null,
    password: options.passwordEnabled ? options.password : null,
    expiresAt: shareExpiryToIso(options.expiryKey),
    maxDownloads: options.downloadKey === "unlimited" ? null : Number(options.downloadKey),
    allowedIps,
  };
}
