-- 0049 · visitor privacy
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: privacy. What a store asks its visitors about cookies, one row per store
-- whose id is the store's id, and its custom pixels. Additive only. Both start
-- empty, which means nothing is asked and nothing is loaded.

CREATE TABLE IF NOT EXISTS `storefront_privacy` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `banner_on` TINYINT(1) NOT NULL,
  `banner_regions` JSON NULL,
  `banner_title` VARCHAR(255) NULL,
  `banner_text` MEDIUMTEXT NULL,
  `banner_position` VARCHAR(255) NULL,
  `banner_scheme` VARCHAR(255) NULL,
  `opt_out_on` TINYINT(1) NOT NULL,
  `opt_out_regions` JSON NULL,
  `opt_out_text` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_storefront_privacy_scope_handle` (`store_id`, `handle`),
  KEY `idx_storefront_privacy_scope` (`store_id`),
  KEY `idx_storefront_privacy_scope_created` (`store_id`, `created_at`, `id`)
);

CREATE TABLE IF NOT EXISTS `storefront_pixels` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `code` MEDIUMTEXT NULL,
  `connected` TINYINT(1) NOT NULL,
  `purposes` JSON NULL,
  `sells_data` TINYINT(1) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_storefront_pixels_name` (`store_id`, `name`),
  UNIQUE KEY `uq_storefront_pixels_scope_handle` (`store_id`, `handle`),
  KEY `idx_storefront_pixels_scope` (`store_id`),
  KEY `idx_storefront_pixels_scope_created` (`store_id`, `created_at`, `id`)
);
