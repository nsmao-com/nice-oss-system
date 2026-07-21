const byteUnits = ["B", "KB", "MB", "GB", "TB", "PB"];

export function formatBytes(value: bigint | number | string) {
  const bytes = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), byteUnits.length - 1);
  const amount = bytes / 1024 ** unitIndex;
  const digits = amount >= 100 || unitIndex === 0 ? 0 : amount >= 10 ? 1 : 2;
  return `${amount.toFixed(digits)} ${byteUnits[unitIndex]}`;
}

function trimAmount(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

/** Live conversion text for forms that edit size in MB / GB. */
export function bytesUnitDescription(bytes: number, inputUnit: "MB" | "GB") {
  const safe = Number.isFinite(bytes) ? Math.max(0, Math.round(bytes)) : 0;
  const mb = safe / 1024 ** 2;
  const gb = safe / 1024 ** 3;
  const pretty = formatBytes(safe);
  const exact = `${safe.toLocaleString("zh-CN")} 字节`;

  if (inputUnit === "MB") {
    return `当前 ${pretty} ≈ ${trimAmount(gb)} GB · ${exact}`;
  }
  return `当前 ${pretty} ≈ ${trimAmount(mb)} MB · ${exact}`;
}

export function formatDate(value: Date | string, withTime = true) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}

export function initials(name: string) {
  const normalized = name.trim();
  if (!normalized) return "NO";
  return Array.from(normalized).slice(0, 2).join("").toUpperCase();
}
