export function splitObjectKey(objectKey: string) {
  const normalized = objectKey.replace(/^\/+/, "").replace(/\/+/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  return {
    parts,
    name: parts[parts.length - 1] || normalized,
    parentPrefix: parts.length > 1 ? `${parts.slice(0, -1).join("/")}/` : "",
  };
}

export function normalizePrefix(prefix?: string | null) {
  if (!prefix) return "";
  const cleaned = prefix.replace(/^\/+/, "").replace(/\/+/g, "/");
  if (!cleaned) return "";
  return cleaned.endsWith("/") ? cleaned : `${cleaned}/`;
}

export type FolderNode = {
  name: string;
  prefix: string;
  objectCount: number;
  sizeBytes: bigint;
};

export type ListedObject = {
  id: string;
  objectKey: string;
  name: string;
  sizeBytes: bigint;
  mimeType: string;
  status: "ACTIVE" | "DELETED";
  createdAt: Date;
  updatedAt: Date;
  originalName: string;
  checksumSha256: string;
  etag: string;
};

export function listPrefixContents<
  T extends {
    id: string;
    objectKey: string;
    sizeBytes: bigint;
    mimeType: string;
    status: "ACTIVE" | "DELETED";
    createdAt: Date;
    updatedAt: Date;
    originalName: string;
    checksumSha256: string;
    etag: string;
  },
>(objects: T[], prefixInput?: string | null) {
  const prefix = normalizePrefix(prefixInput);
  const folders = new Map<string, FolderNode>();
  const files: ListedObject[] = [];

  for (const object of objects) {
    if (prefix && !object.objectKey.startsWith(prefix)) continue;
    const rest = prefix ? object.objectKey.slice(prefix.length) : object.objectKey;
    if (!rest) continue;

    const slash = rest.indexOf("/");
    if (slash >= 0) {
      const folderName = rest.slice(0, slash);
      const folderPrefix = `${prefix}${folderName}/`;
      const current = folders.get(folderPrefix) ?? {
        name: folderName,
        prefix: folderPrefix,
        objectCount: 0,
        sizeBytes: BigInt(0),
      };
      if (object.status === "ACTIVE") {
        current.objectCount += 1;
        current.sizeBytes += object.sizeBytes;
      }
      folders.set(folderPrefix, current);
      continue;
    }

    // Hide empty-folder markers from the file list.
    if (rest === ".keep" && object.sizeBytes === BigInt(0)) continue;

    files.push({
      id: object.id,
      objectKey: object.objectKey,
      name: rest,
      sizeBytes: object.sizeBytes,
      mimeType: object.mimeType,
      status: object.status,
      createdAt: object.createdAt,
      updatedAt: object.updatedAt,
      originalName: object.originalName,
      checksumSha256: object.checksumSha256,
      etag: object.etag,
    });
  }

  return {
    prefix,
    folders: Array.from(folders.values()).sort((a, b) => a.name.localeCompare(b.name)),
    files: files.sort((a, b) => {
      if (a.status !== b.status) return a.status === "ACTIVE" ? -1 : 1;
      return b.createdAt.getTime() - a.createdAt.getTime();
    }),
  };
}

export function breadcrumbFromPrefix(prefix: string) {
  const normalized = normalizePrefix(prefix);
  if (!normalized) return [] as Array<{ label: string; prefix: string }>;
  const parts = normalized.replace(/\/$/, "").split("/");
  return parts.map((part, index) => ({
    label: part,
    prefix: `${parts.slice(0, index + 1).join("/")}/`,
  }));
}
