-- Nice OSS · API access tokens
-- Applied: 2026-07-18
-- Database: nice_oss

CREATE TABLE IF NOT EXISTS `api_access_tokens` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `token_prefix` VARCHAR(16) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `scopes` JSON NOT NULL,
  `last_used_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_api_access_tokens_hash` (`token_hash`),
  KEY `idx_api_access_tokens_user` (`user_id`, `revoked_at`),
  KEY `idx_api_access_tokens_prefix` (`token_prefix`),
  CONSTRAINT `fk_api_access_tokens_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
