-- 0003 · release-api module release states
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Expand and migrate. `enabled` stays: older code and the terminal kill switch
-- still read and write it. Nobody's access changes: on becomes public and off
-- stays off.
--
-- A module with no row used to be on for everybody and now is not, so an
-- install that already has stores gets that recorded for every module that
-- existed when this was written. A new install has no stores when this runs, so
-- it gets no rows and its commerce modules start off.

ALTER TABLE `platform_module_states` ADD COLUMN `release_state` VARCHAR(64) NULL;
UPDATE `platform_module_states`
  SET `release_state` = CASE WHEN `enabled` = 1 THEN 'public' ELSE 'off' END
  WHERE `release_state` IS NULL;
CREATE TABLE IF NOT EXISTS `platform_module_stores` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `module_id` VARCHAR(255) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_platform_module_stores_handle ON `platform_module_stores` (`handle`);
UPDATE `platform_module_states`
  SET `enabled` = 1, `release_state` = 'public', `deleted_at` = NULL
  WHERE `deleted_at` IS NOT NULL;
INSERT INTO `platform_module_states` (`id`, `handle`, `module_id`, `enabled`, `release_state`, `reason`)
SELECT CONCAT('release-0003-', m.`id`), m.`id`, m.`id`, 1, 'public', 'Already in use when release states were added.'
FROM (
  SELECT 'ads' AS `id`
  UNION ALL SELECT 'apps'
  UNION ALL SELECT 'billing'
  UNION ALL SELECT 'catalog'
  UNION ALL SELECT 'catalogs'
  UNION ALL SELECT 'checkout'
  UNION ALL SELECT 'content'
  UNION ALL SELECT 'customers'
  UNION ALL SELECT 'delivery'
  UNION ALL SELECT 'developer'
  UNION ALL SELECT 'discounts'
  UNION ALL SELECT 'distribution'
  UNION ALL SELECT 'files'
  UNION ALL SELECT 'functions'
  UNION ALL SELECT 'gift-cards'
  UNION ALL SELECT 'inventory'
  UNION ALL SELECT 'orders'
  UNION ALL SELECT 'payments'
  UNION ALL SELECT 'storefront'
) m
WHERE EXISTS (SELECT 1 FROM `stores`)
  AND NOT EXISTS (SELECT 1 FROM `platform_module_states` s WHERE s.`handle` = m.`id`);
