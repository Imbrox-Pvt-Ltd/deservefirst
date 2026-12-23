-- 0011 · storefront menu translations
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-storefront-2. A menu's title and item labels in the store's other
-- languages. Additive only. 0010 belongs to the mail lane.

CREATE TABLE IF NOT EXISTS `menus_translations` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field` VARCHAR(255) NOT NULL,
  `locale` VARCHAR(35) NOT NULL,
  `value` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `outdated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_menus_tr ON `menus_translations` (`store_id`, `owner_id`, `field`, `locale`);
