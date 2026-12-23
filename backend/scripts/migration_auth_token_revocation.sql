-- Migration: Auth Token Revocation (Option A + B)
-- Date: 2026-12-23
-- Description: Adds per-user token_version for global session invalidation (password/role/deactivation)
--              and revoked_tokens table for per-token (jti) logout denylist.

-- 1. Add token_version to users (idempotent)
SET @col_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'token_version'
);
SET @sql_add_col = IF(
  @col_exists = 0,
  'ALTER TABLE `users` ADD COLUMN `token_version` int UNSIGNED NOT NULL DEFAULT 1 COMMENT ''Incremented on password change, role change, or deactivation to invalidate active JWTs'' AFTER `is_active`',
  'SELECT 1'
);
PREPARE stmt_add_col FROM @sql_add_col;
EXECUTE stmt_add_col;
DEALLOCATE PREPARE stmt_add_col;

-- 2. Create revoked_tokens table for per-device logout (jti denylist)
CREATE TABLE IF NOT EXISTS `revoked_tokens` (
  `jti` char(36) COLLATE utf8mb4_general_ci NOT NULL,
  `user_id` int UNSIGNED NOT NULL,
  `expires_at` timestamp NOT NULL,
  `revoked_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`jti`),
  KEY `idx_revoked_tokens_expires_at` (`expires_at`),
  KEY `idx_revoked_tokens_user_id` (`user_id`),
  CONSTRAINT `fk_revoked_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
