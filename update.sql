-- Nice OSS · schema apply log
-- The target database is selected by DB_NAME / the active MySQL connection.
-- Production startup now applies sql/001-006 automatically and idempotently.

-- Tables created (IF NOT EXISTS):
--   users
--   sessions
--   buckets
--   objects
--   share_links
--   auth_attempts
--   download_logs
--   audit_logs
--   system_settings
--
-- No seed data. First administrator is created via /setup.

SOURCE sql/001_create_nice_oss.sql;

-- Applied: 2026-07-18
-- Seed default system_policy into system_settings when missing.
-- No schema change; uses existing system_settings JSON value column.

INSERT INTO system_settings (setting_key, value, updated_by_id, updated_at)
SELECT 'system_policy',
       JSON_OBJECT(
         'maxUploadBytes', 1073741824,
         'defaultUserQuotaBytes', 10737418240,
         'maxBucketsPerUser', 50,
         'maxObjectsPerBucket', 50000,
         'maxActiveSharesPerUser', 200,
         'maxShareExpiryDays', 365,
         'requireSharePassword', false,
         'allowAnonymousShares', true,
         'blockedExtensions', JSON_ARRAY('.exe','.bat','.cmd','.com','.msi','.scr','.ps1','.vbs'),
         'allowedMimePrefixes', JSON_ARRAY(),
         'maintenanceMode', false,
         'maintenanceMessage', '系统维护中，请稍后再试。'
       ),
       (SELECT id FROM users WHERE role = 'ADMIN' ORDER BY created_at ASC LIMIT 1),
       NOW(3)
WHERE NOT EXISTS (
  SELECT 1 FROM system_settings WHERE setting_key = 'system_policy'
);

-- Applied: 2026-07-18
-- API access tokens for Cloudflare-style programmatic access.
SOURCE sql/002_api_access_tokens.sql;

-- Applied: 2026-07-21
-- Advanced features: multipart, public buckets, versioning, webhooks, prefix shares, lifecycle
SOURCE sql/003_advanced_features.sql;

-- Applied: 2026-07-21
-- User avatar + multi-cloud storage backend (local / Cloudflare R2 / Aliyun OSS / Tencent COS / custom S3)
SOURCE sql/004_avatar_and_storage_backend.sql;

-- Applied: 2026-07-21
-- Share/bucket IP allowlists for anti-hotlink and share access control
SOURCE sql/005_security_ip_allowlists.sql;

-- Applied: 2026-07-21
-- S3-compatible Access Key ID + encrypted secret for AWS SDK / SigV4
SOURCE sql/006_s3_access_keys.sql;

-- Applied: 2026-07-21
-- Added scripts/init-db.cjs and scripts/production-start.cjs.
-- Docker, pnpm start, PM2, and release packages now initialize/upgrade the
-- selected database automatically before the application accepts traffic.
