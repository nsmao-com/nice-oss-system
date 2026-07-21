-- Nice OSS · advanced features
-- Applied: 2026-07-21
-- Multipart upload, public buckets, versioning, webhooks, folder shares, lifecycle

-- Apply against the Nice OSS database (select `nice_oss` before running).
-- Buckets: public read / CORS / referer / versioning / trash retention

SET @schema := DATABASE();

-- buckets columns
SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'buckets' AND COLUMN_NAME = 'public_read'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `buckets` ADD COLUMN `public_read` TINYINT(1) NOT NULL DEFAULT 0 AFTER `status`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'buckets' AND COLUMN_NAME = 'versioning_enabled'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `buckets` ADD COLUMN `versioning_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `public_read`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'buckets' AND COLUMN_NAME = 'cors_origins'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `buckets` ADD COLUMN `cors_origins` JSON NULL AFTER `versioning_enabled`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'buckets' AND COLUMN_NAME = 'referer_allowlist'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `buckets` ADD COLUMN `referer_allowlist` JSON NULL AFTER `cors_origins`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'buckets' AND COLUMN_NAME = 'trash_retention_days'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `buckets` ADD COLUMN `trash_retention_days` INT UNSIGNED NULL AFTER `referer_allowlist`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- share_links: folder/prefix shares
SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND COLUMN_NAME = 'share_type'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `share_links` ADD COLUMN `share_type` ENUM(''OBJECT'',''PREFIX'') NOT NULL DEFAULT ''OBJECT'' AFTER `object_id`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND COLUMN_NAME = 'bucket_id'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `share_links` ADD COLUMN `bucket_id` CHAR(36) NULL AFTER `share_type`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND COLUMN_NAME = 'prefix'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `share_links` ADD COLUMN `prefix` VARCHAR(512) NULL AFTER `bucket_id`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- make object_id nullable for prefix shares
SET @is_nullable := (
  SELECT IS_NULLABLE FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND COLUMN_NAME = 'object_id'
  LIMIT 1
);
SET @sql := IF(@is_nullable = 'NO',
  'ALTER TABLE `share_links` MODIFY COLUMN `object_id` CHAR(36) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @fk := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND CONSTRAINT_NAME = 'fk_share_links_bucket'
);
SET @sql := IF(@fk = 0,
  'ALTER TABLE `share_links` ADD CONSTRAINT `fk_share_links_bucket` FOREIGN KEY (`bucket_id`) REFERENCES `buckets` (`id`) ON DELETE CASCADE ON UPDATE CASCADE',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND INDEX_NAME = 'idx_share_links_bucket_prefix'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `share_links` ADD KEY `idx_share_links_bucket_prefix` (`bucket_id`, `share_type`, `is_active`)',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- multipart uploads
CREATE TABLE IF NOT EXISTS `multipart_uploads` (
  `id` CHAR(36) NOT NULL,
  `upload_token` VARCHAR(64) NOT NULL,
  `bucket_id` CHAR(36) NOT NULL,
  `created_by_id` CHAR(36) NOT NULL,
  `object_key` VARCHAR(512) NOT NULL,
  `original_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(191) NOT NULL DEFAULT 'application/octet-stream',
  `status` ENUM('IN_PROGRESS','COMPLETED','ABORTED') NOT NULL DEFAULT 'IN_PROGRESS',
  `part_size_bytes` INT UNSIGNED NOT NULL DEFAULT 8388608,
  `expires_at` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_multipart_uploads_token` (`upload_token`),
  KEY `idx_multipart_uploads_bucket` (`bucket_id`, `status`),
  KEY `idx_multipart_uploads_expiry` (`expires_at`),
  CONSTRAINT `fk_multipart_uploads_bucket`
    FOREIGN KEY (`bucket_id`) REFERENCES `buckets` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_multipart_uploads_user`
    FOREIGN KEY (`created_by_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS `multipart_parts` (
  `id` CHAR(36) NOT NULL,
  `upload_id` CHAR(36) NOT NULL,
  `part_number` INT UNSIGNED NOT NULL,
  `storage_key` VARCHAR(191) NOT NULL,
  `size_bytes` BIGINT UNSIGNED NOT NULL,
  `etag` VARCHAR(96) NOT NULL,
  `checksum_sha256` CHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_multipart_parts_upload_part` (`upload_id`, `part_number`),
  CONSTRAINT `fk_multipart_parts_upload`
    FOREIGN KEY (`upload_id`) REFERENCES `multipart_uploads` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- object versions
CREATE TABLE IF NOT EXISTS `object_versions` (
  `id` CHAR(36) NOT NULL,
  `object_id` CHAR(36) NOT NULL,
  `version_number` INT UNSIGNED NOT NULL,
  `storage_key` VARCHAR(191) NOT NULL,
  `size_bytes` BIGINT UNSIGNED NOT NULL,
  `mime_type` VARCHAR(191) NOT NULL,
  `checksum_sha256` CHAR(64) NOT NULL,
  `etag` VARCHAR(96) NOT NULL,
  `created_by_id` CHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_object_versions_object_version` (`object_id`, `version_number`),
  KEY `idx_object_versions_object_created` (`object_id`, `created_at`),
  CONSTRAINT `fk_object_versions_object`
    FOREIGN KEY (`object_id`) REFERENCES `objects` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_object_versions_user`
    FOREIGN KEY (`created_by_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- webhooks
CREATE TABLE IF NOT EXISTS `webhooks` (
  `id` CHAR(36) NOT NULL,
  `owner_id` CHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `url` VARCHAR(1024) NOT NULL,
  `secret` VARCHAR(128) NOT NULL,
  `events` JSON NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_triggered_at` DATETIME(3) NULL,
  `last_status` VARCHAR(32) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_webhooks_owner_active` (`owner_id`, `is_active`),
  CONSTRAINT `fk_webhooks_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
