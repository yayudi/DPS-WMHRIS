-- Migration: Rename localization_translations namespace from master_data.media.* to media.*
-- Date: 2026-12-22
-- Description: Aligns database-backed i18n keys with the standalone frontend/src/modules/media/ module
--              and bumps localization_locales.version to bust cached client dictionaries (ETag).

-- 1. Copy legacy (master_data, media.<key>) rows to (media, <key>) without overwriting existing media rows.
INSERT IGNORE INTO `localization_translations` (`locale_code`, `module`, `translation_key`, `translation_value`)
SELECT
  `locale_code`,
  'media',
  SUBSTRING(`translation_key`, 7),
  `translation_value`
FROM `localization_translations`
WHERE `module` = 'master_data'
  AND `translation_key` LIKE 'media.%';

-- 2. Delete legacy rows once their corresponding media rows exist.
DELETE old_t
FROM `localization_translations` old_t
INNER JOIN `localization_translations` new_t
  ON new_t.`locale_code` = old_t.`locale_code`
 AND new_t.`module` = 'media'
 AND new_t.`translation_key` = SUBSTRING(old_t.`translation_key`, 7)
WHERE old_t.`module` = 'master_data'
  AND old_t.`translation_key` LIKE 'media.%';

-- 3. Increment active locale version numbers so clients invalidate cached dictionaries.
UPDATE `localization_locales`
SET `version` = `version` + 1
WHERE `is_active` = 1;
