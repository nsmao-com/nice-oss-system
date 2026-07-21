-- Avatar field + storage backend setting (Cloudflare R2 / Aliyun / Tencent / local)
-- Idempotent: safe to re-run

SET @db := DATABASE();

-- users.avatar_key
SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar_key'
);
SET @sql := IF(
  @exists = 0,
  'ALTER TABLE `users` ADD COLUMN `avatar_key` VARCHAR(191) NULL COMMENT ''头像对象键'' AFTER `display_name`',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Default storage backend setting (local filesystem)
INSERT INTO `system_settings` (`setting_key`, `value`, `updated_by_id`, `updated_at`)
SELECT 'storage_backend',
       JSON_OBJECT(
         'provider', 'local',
         'preset', 'local',
         'displayName', '本地磁盘',
         'rootPathHint', '',
         's3', JSON_OBJECT(
           'endpoint', '',
           'region', 'auto',
           'bucket', '',
           'accessKeyId', '',
           'secretAccessKey', '',
           'forcePathStyle', true,
           'publicBaseUrl', ''
         )
       ),
       (SELECT id FROM users WHERE role = 'ADMIN' ORDER BY created_at ASC LIMIT 1),
       NOW(3)
WHERE NOT EXISTS (
  SELECT 1 FROM system_settings WHERE setting_key = 'storage_backend'
);
