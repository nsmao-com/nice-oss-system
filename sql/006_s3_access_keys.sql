-- S3-compatible Access Key / Secret for AWS SDK clients
-- Adds access_key_id + encrypted secret for SigV4 verification.

SET @db := DATABASE();

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'api_access_tokens' AND COLUMN_NAME = 'access_key_id'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE `api_access_tokens` ADD COLUMN `access_key_id` varchar(32) NULL AFTER `token_prefix`',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'api_access_tokens' AND COLUMN_NAME = 'secret_encrypted'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE `api_access_tokens` ADD COLUMN `secret_encrypted` varchar(512) NULL AFTER `token_hash`',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'api_access_tokens' AND INDEX_NAME = 'uq_api_access_tokens_access_key'
);
SET @sql := IF(
  @idx_exists = 0,
  'ALTER TABLE `api_access_tokens` ADD UNIQUE KEY `uq_api_access_tokens_access_key` (`access_key_id`)',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
