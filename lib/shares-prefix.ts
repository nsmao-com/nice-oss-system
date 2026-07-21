export function normalizeSharePrefix(raw: string) {
  const value = raw.trim().replaceAll("\\", "/").replace(/^\/+/, "");
  if (!value) return "";
  return value.endsWith("/") ? value : `${value}/`;
}

export function objectKeyMatchesSharePrefix(objectKey: string, prefix: string) {
  const normalized = normalizeSharePrefix(prefix);
  if (!normalized) return true;
  const base = normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
  return objectKey === base || objectKey.startsWith(`${base}/`);
}
