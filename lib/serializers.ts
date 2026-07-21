type SerializableUser = {
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  avatarKey?: string | null;
  role: string;
  status: string;
  storageQuotaBytes: bigint;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  passwordHash?: string;
  passwordChangedAt?: Date;
};

type SerializableObject = {
  id: string;
  bucketId: string;
  objectKey: string;
  originalName: string;
  sizeBytes: bigint;
  mimeType: string;
  checksumSha256: string;
  etag: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

export function serializeUser(user: SerializableUser) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    hasAvatar: Boolean(user.avatarKey),
    role: user.role,
    status: user.status,
    storageQuotaBytes: user.storageQuotaBytes.toString(),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function serializeObject(object: SerializableObject) {
  return { ...object, sizeBytes: object.sizeBytes.toString() };
}
