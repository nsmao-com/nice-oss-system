/** Allocate `name (1).ext` style keys without colliding against a taken set. */
export function allocateUniqueObjectKey(desired: string, taken: Set<string>) {
  if (!taken.has(desired)) return desired;
  const lastSlash = desired.lastIndexOf("/");
  const dir = lastSlash >= 0 ? desired.slice(0, lastSlash + 1) : "";
  const name = lastSlash >= 0 ? desired.slice(lastSlash + 1) : desired;
  const lastDot = name.lastIndexOf(".");
  const hasExt = lastDot > 0 && lastDot < name.length - 1;
  const base = hasExt ? name.slice(0, lastDot) : name;
  const ext = hasExt ? name.slice(lastDot) : "";
  let index = 1;
  while (taken.has(`${dir}${base} (${index})${ext}`)) {
    index += 1;
  }
  return `${dir}${base} (${index})${ext}`;
}

export function guessFileNameFromUrl(rawUrl: string) {
  try {
    const pathname = new URL(rawUrl).pathname;
    const base = pathname.split("/").filter(Boolean).at(-1);
    if (base) return decodeURIComponent(base).slice(0, 255);
  } catch {
    // ignore
  }
  return `remote-${Date.now()}`;
}
