-- 0011 · private_store storefront access
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: private-store. Whether a store is open to everybody. Additive only.
-- One row per store: the row's id is the store's id, and a store with no row is
-- private. So the last statement matters: every store that exists today stays
-- as public as it was. It skips a store that has a row, so it can run again.

CREATE TABLE IF NOT EXISTS `storefront_access` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `state` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NULL,
  `visitor_message` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_storefront_access_scope_handle` (`store_id`, `handle`),
  KEY `idx_storefront_access_scope` (`store_id`),
  KEY `idx_storefront_access_scope_created` (`store_id`, `created_at`, `id`)
);

INSERT INTO `storefront_access` (`id`, `store_id`, `state`, `version`)
SELECT s.`id`, s.`id`, CASE WHEN s.`type` = 'password_protected' THEN 'private' ELSE 'open' END, 1
FROM `stores` s
WHERE NOT EXISTS (SELECT 1 FROM `storefront_access` a WHERE a.`id` = s.`id`);
