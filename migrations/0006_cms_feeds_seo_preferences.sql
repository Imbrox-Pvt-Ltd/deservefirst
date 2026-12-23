-- 0006 · cms_feeds_seo_preferences
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Destructive changes (DROP, MODIFY, RENAME) belong here, written deliberately,
-- and follow expand → migrate → contract (§17.2): add the new shape, move the
-- data while both exist, and remove the old one in a LATER migration once
-- nothing reads it.


-- One row per store: the row's id is the store's id.
CREATE TABLE IF NOT EXISTS `storefront_preferences` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `home_title` VARCHAR(255) NULL,
  `home_description` MEDIUMTEXT NULL,
  `social_image_file_id` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_storefront_preferences_scope_handle` (`store_id`, `handle`),
  KEY `idx_storefront_preferences_scope` (`store_id`),
  KEY `idx_storefront_preferences_scope_created` (`store_id`, `created_at`, `id`)
);
