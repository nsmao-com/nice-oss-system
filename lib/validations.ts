import { z } from "zod";

const username = z
  .string({ error: "请输入账号" })
  .trim()
  .min(1, "请输入账号")
  .min(3, "用户名至少需要 3 个字符")
  .max(32, "用户名不能超过 32 个字符")
  .regex(/^[a-zA-Z0-9._-]+$/, "用户名只能包含字母、数字、点、下划线和短横线")
  .transform((value) => value.toLowerCase());

const password = z
  .string({ error: "请输入密码" })
  .min(1, "请输入密码")
  .min(10, "密码至少需要 10 个字符")
  .max(128, "密码不能超过 128 个字符")
  .regex(/[a-z]/, "密码需要包含小写字母")
  .regex(/[A-Z]/, "密码需要包含大写字母")
  .regex(/\d/, "密码需要包含数字");

const optionalEmail = z
  .union([z.literal(""), z.string().email("邮箱格式不正确")])
  .transform((value) => value || null);

const displayName = z
  .string({ error: "请输入显示名称" })
  .trim()
  .min(1, "请输入显示名称")
  .min(2, "显示名称至少 2 个字符")
  .max(100, "显示名称不能超过 100 个字符");

export const setupSchema = z
  .object({
    username,
    displayName,
    email: optionalEmail,
    password,
    confirmPassword: z.string({ error: "请再次输入密码" }).min(1, "请再次输入密码"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "两次输入的密码不一致",
  });

export const loginSchema = z.object({
  username: z
    .string({ error: "请输入账号" })
    .trim()
    .min(1, "请输入账号")
    .max(64, "账号过长")
    .transform((value) => value.toLowerCase()),
  password: z.string({ error: "请输入密码" }).min(1, "请输入密码").max(128, "密码过长"),
});

export const bucketCreateSchema = z.object({
  name: z
    .string({ error: "请输入存储桶名称" })
    .trim()
    .min(1, "请输入存储桶名称")
    .min(2, "名称至少 2 个字符")
    .max(100, "名称不能超过 100 个字符"),
  slug: z
    .string({ error: "请输入存储桶标识" })
    .trim()
    .toLowerCase()
    .min(1, "请输入存储桶标识")
    .min(3, "标识至少 3 个字符")
    .max(63, "标识不能超过 63 个字符")
    .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/, "标识只能使用小写字母、数字和短横线，且不能以短横线开头或结尾"),
  description: z
    .string()
    .trim()
    .max(255, "描述不能超过 255 个字符")
    .optional()
    .transform((value) => value || null),
});

export const bucketUpdateSchema = z.object({
  name: z.string().trim().min(2, "名称至少 2 个字符").max(100, "名称不能超过 100 个字符").optional(),
  description: z.string().trim().max(255, "描述不能超过 255 个字符").nullable().optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  publicRead: z.boolean().optional(),
  versioningEnabled: z.boolean().optional(),
  corsOrigins: z.array(z.string().trim().min(1).max(512)).max(50).nullable().optional(),
  refererAllowlist: z.array(z.string().trim().min(1).max(512)).max(50).nullable().optional(),
  ipAllowlist: z.array(z.string().trim().min(1).max(64)).max(200).nullable().optional(),
  trashRetentionDays: z
    .union([
      z.null(),
      z.coerce.number().int("必须是整数").min(1, "至少 1 天").max(3660, "保留天数过长"),
    ])
    .optional(),
});

const shareCommonFields = {
  label: z
    .preprocess((value) => (value === null || value === undefined ? "" : value), z.string())
    .pipe(z.string().trim().max(100, "备注不能超过 100 个字符"))
    .transform((value) => value || null),
  password: z
    .preprocess((value) => (value === null || value === undefined ? "" : value), z.string())
    .pipe(
      z
        .string()
        .trim()
        .refine((value) => value === "" || value.length >= 6, "分享密码至少 6 位")
        .refine((value) => value.length <= 128, "分享密码过长"),
    )
    .transform((value) => value || null),
  expiresAt: z.preprocess(
    (value) => (value === null || value === undefined || value === "" ? null : value),
    z.union([
      z.null(),
      z
        .string()
        .trim()
        .refine((value) => !Number.isNaN(Date.parse(value)), "过期时间格式不正确"),
    ]),
  ),
  maxDownloads: z.preprocess((value) => {
    if (value === "" || value === null || value === undefined) return null;
    return value;
  }, z.coerce.number({ error: "下载次数必须是数字" }).int("下载次数必须是整数").min(1, "至少允许 1 次下载").max(1_000_000, "下载次数过大").nullable()),
  allowedIps: z
    .preprocess((value) => {
      if (value === null || value === undefined || value === "") return [];
      if (Array.isArray(value)) return value;
      if (typeof value === "string") {
        return value
          .split(/[\n,，\s]+/)
          .map((item) => item.trim())
          .filter(Boolean);
      }
      return value;
    }, z.array(z.string().trim().min(1).max(64)).max(200))
    .optional()
    .default([]),
};

export const shareCreateSchema = z.union([
  z.object({
    shareType: z.literal("OBJECT").optional().default("OBJECT"),
    objectId: z.string().uuid("对象 ID 无效"),
    ...shareCommonFields,
  }),
  z.object({
    shareType: z.literal("PREFIX"),
    bucketId: z.string().uuid("存储桶 ID 无效"),
    prefix: z
      .string({ error: "请输入目录前缀" })
      .trim()
      .max(512, "前缀不能超过 512 个字符")
      .transform((value) => value.replaceAll("\\", "/")),
    ...shareCommonFields,
  }),
]);

export const webhookCreateSchema = z.object({
  name: z
    .string({ error: "请输入 Webhook 名称" })
    .trim()
    .min(1, "请输入 Webhook 名称")
    .max(100, "名称不能超过 100 个字符"),
  url: z.string({ error: "请输入 URL" }).trim().url("URL 格式不正确").max(1024, "URL 过长"),
  secret: z
    .string()
    .trim()
    .min(16, "密钥至少 16 个字符")
    .max(128, "密钥过长")
    .optional(),
  events: z
    .array(z.enum(["object.upload", "object.delete", "object.purge", "share.create"]))
    .min(1, "至少选择一个事件"),
  isActive: z.boolean().optional().default(true),
});

export const webhookUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  url: z.string().trim().url().max(1024).optional(),
  secret: z.string().trim().min(16).max(128).optional(),
  events: z
    .array(z.enum(["object.upload", "object.delete", "object.purge", "share.create"]))
    .min(1)
    .optional(),
  isActive: z.boolean().optional(),
});

export const objectRenameSchema = z.object({
  objectKey: z
    .string({ error: "请输入对象路径" })
    .trim()
    .min(1, "请输入对象路径")
    .max(512, "对象路径不能超过 512 个字符"),
});

export const objectCopySchema = objectRenameSchema;

export const folderCreateSchema = z.object({
  name: z
    .string({ error: "请输入文件夹名称" })
    .trim()
    .min(1, "请输入文件夹名称")
    .max(100, "文件夹名称不能超过 100 个字符")
    .regex(/^[^\\/:*?"<>|]+$/, "文件夹名称包含非法字符"),
});

export const fetchUrlUploadSchema = z.object({
  url: z.url({ error: "请输入有效的 URL" }).max(2048, "URL 过长"),
  objectKey: z
    .string()
    .trim()
    .max(512, "对象路径不能超过 512 个字符")
    .optional()
    .transform((value) => value || undefined),
  allowOverwrite: z.boolean().optional().default(false),
});

export const bulkZipDownloadSchema = z.object({
  objectIds: z
    .array(z.string().uuid("对象 ID 无效"))
    .min(1, "请至少选择一个对象")
    .max(50, "一次最多打包 50 个对象"),
});

export const shareUnlockSchema = z.object({
  password: z.string({ error: "请输入分享密码" }).min(1, "请输入分享密码").max(128, "密码过长"),
});

export const adminUserCreateSchema = z.object({
  username,
  displayName,
  email: optionalEmail,
  password,
  role: z.enum(["ADMIN", "USER"], { error: "请选择角色" }).default("USER"),
  storageQuotaBytes: z.coerce
    .number({ error: "请填写存储配额" })
    .int("配额必须是整数")
    .min(0, "配额不能为负数")
    .max(Number.MAX_SAFE_INTEGER, "配额过大")
    .optional(),
});

export const adminUserUpdateSchema = z.object({
  displayName: displayName.optional(),
  email: optionalEmail.optional(),
  role: z.enum(["ADMIN", "USER"]).optional(),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  storageQuotaBytes: z.coerce
    .number()
    .int("配额必须是整数")
    .min(0, "配额不能为负数")
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
  password: password.optional(),
});

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string({ error: "请输入当前密码" }).min(1, "请输入当前密码").max(128),
    newPassword: password,
    confirmPassword: z.string({ error: "请确认新密码" }).min(1, "请确认新密码"),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "两次输入的新密码不一致",
  });

export const profileUpdateSchema = z.object({
  displayName,
  email: optionalEmail,
});

export const bulkObjectIdsSchema = z.object({
  objectIds: z
    .array(z.string().uuid("对象 ID 无效"))
    .min(1, "请至少选择一个对象")
    .max(500, "一次最多操作 500 个对象"),
});

export const apiTokenCreateSchema = z.object({
  name: z
    .string({ error: "请输入 Token 名称" })
    .trim()
    .min(1, "请输入 Token 名称")
    .max(100, "名称不能超过 100 个字符"),
  scopes: z
    .array(z.enum(["read", "write", "share"]))
    .min(1, "至少选择一个权限")
    .default(["read", "write"]),
  expiresInDays: z
    .preprocess(
      (value) => (value === "" || value === null || value === undefined ? null : value),
      z.coerce
        .number({ error: "过期天数必须是数字" })
        .int("必须是整数")
        .min(1, "至少 1 天")
        .max(3650, "不能超过 3650 天")
        .nullable(),
    )
    .optional(),
});