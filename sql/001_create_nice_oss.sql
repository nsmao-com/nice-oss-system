-- Nice OSS schema bootstrap
-- Safe to re-run: uses IF NOT EXISTS.
-- The target database is selected by scripts/init-db.cjs through DB_NAME.

CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `email` VARCHAR(191) NULL,
  `display_name` VARCHAR(100) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('ADMIN', 'USER') NOT NULL DEFAULT 'USER',
  `status` ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  `storage_quota_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 10737418240,
  `last_login_at` DATETIME(3) NULL,
  `password_changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sessions` (
  `id` CHAR(64) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(512) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_sessions_user_expiry` (`user_id`, `expires_at`),
  KEY `idx_sessions_expiry` (`expires_at`),
  CONSTRAINT `fk_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `buckets` (
  `id` CHAR(36) NOT NULL,
  `owner_id` CHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `slug` VARCHAR(63) NOT NULL,
  `description` VARCHAR(255) NULL,
  `status` ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_buckets_slug` (`slug`),
  KEY `idx_buckets_owner_status` (`owner_id`, `status`),
  CONSTRAINT `fk_buckets_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `objects` (
  `id` CHAR(36) NOT NULL,
  `bucket_id` CHAR(36) NOT NULL,
  `uploaded_by_id` CHAR(36) NOT NULL,
  `object_key` VARCHAR(512) NOT NULL,
  `original_name` VARCHAR(255) NOT NULL,
  `storage_key` VARCHAR(191) NOT NULL,
  `size_bytes` BIGINT UNSIGNED NOT NULL,
  `mime_type` VARCHAR(191) NOT NULL,
  `checksum_sha256` CHAR(64) NOT NULL,
  `etag` VARCHAR(96) NOT NULL,
  `metadata` JSON NULL,
  `status` ENUM('ACTIVE', 'DELETED') NOT NULL DEFAULT 'ACTIVE',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_objects_storage_key` (`storage_key`),
  UNIQUE KEY `uq_objects_bucket_key` (`bucket_id`, `object_key`),
  KEY `idx_objects_bucket_status_created` (`bucket_id`, `status`, `created_at`),
  KEY `idx_objects_uploader_status` (`uploaded_by_id`, `status`),
  CONSTRAINT `fk_objects_bucket`
    FOREIGN KEY (`bucket_id`) REFERENCES `buckets` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_objects_uploader`
    FOREIGN KEY (`uploaded_by_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `share_links` (
  `id` CHAR(36) NOT NULL,
  `object_id` CHAR(36) NOT NULL,
  `created_by_id` CHAR(36) NOT NULL,
  `label` VARCHAR(100) NULL,
  `token_hash` CHAR(64) NOT NULL,
  `token_encrypted` VARCHAR(512) NOT NULL,
  `password_hash` VARCHAR(255) NULL,
  `expires_at` DATETIME(3) NULL,
  `max_downloads` INT UNSIGNED NULL,
  `download_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_download_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_share_links_token_hash` (`token_hash`),
  KEY `idx_share_links_object_active` (`object_id`, `is_active`),
  KEY `idx_share_links_creator_active_created` (`created_by_id`, `is_active`, `created_at`),
  KEY `idx_share_links_expiry` (`expires_at`),
  CONSTRAINT `fk_share_links_object`
    FOREIGN KEY (`object_id`) REFERENCES `objects` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_share_links_creator`
    FOREIGN KEY (`created_by_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_attempts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `identity_hash` CHAR(64) NOT NULL,
  `ip_address` VARCHAR(45) NOT NULL,
  `successful` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_auth_attempts_identity` (`identity_hash`, `successful`, `created_at`),
  KEY `idx_auth_attempts_ip` (`ip_address`, `successful`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `download_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `object_id` CHAR(36) NULL,
  `share_link_id` CHAR(36) NULL,
  `user_id` CHAR(36) NULL,
  `download_type` ENUM('AUTHENTICATED', 'SHARED') NOT NULL,
  `result` ENUM('SERVED', 'DENIED') NOT NULL DEFAULT 'SERVED',
  `bytes_served` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(512) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_download_logs_object_created` (`object_id`, `created_at`),
  KEY `idx_download_logs_share_created` (`share_link_id`, `created_at`),
  KEY `idx_download_logs_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_download_logs_object`
    FOREIGN KEY (`object_id`) REFERENCES `objects` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_download_logs_share`
    FOREIGN KEY (`share_link_id`) REFERENCES `share_links` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_download_logs_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_user_id` CHAR(36) NULL,
  `action` VARCHAR(64) NOT NULL,
  `resource_type` VARCHAR(32) NOT NULL,
  `resource_id` VARCHAR(64) NULL,
  `summary` VARCHAR(255) NOT NULL,
  `metadata` JSON NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(512) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_audit_logs_actor_created` (`actor_user_id`, `created_at`),
  KEY `idx_audit_logs_resource_created` (`resource_type`, `resource_id`, `created_at`),
  KEY `idx_audit_logs_created` (`created_at`),
  CONSTRAINT `fk_audit_logs_actor`
    FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `system_settings` (
  `setting_key` VARCHAR(100) NOT NULL,
  `value` JSON NOT NULL,
  `updated_by_id` CHAR(36) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`setting_key`),
  CONSTRAINT `fk_system_settings_user`
    FOREIGN KEY (`updated_by_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
