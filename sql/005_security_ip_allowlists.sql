-- Applied: 2026-07-21
-- Security hardening: share IP allowlist + public bucket IP allowlist

SET @schema := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'share_links' AND COLUMN_NAME = 'allowed_ips'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `share_links` ADD COLUMN `allowed_ips` JSON NULL AFTER `max_downloads`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'buckets' AND COLUMN_NAME = 'ip_allowlist'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE `buckets` ADD COLUMN `ip_allowlist` JSON NULL AFTER `referer_allowlist`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
