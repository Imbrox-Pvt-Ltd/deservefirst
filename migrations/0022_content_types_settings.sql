-- 0022 · content types
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. What a content type may switch on: pages for its
-- entries, their address, and what search listings are taken from. Additive,
-- except for one rule: an entry's handle was unique in the whole store and is
-- now unique in its type. No row can break the new rule that kept the old one.
--
-- Entries that themes read today stay readable.

ALTER TABLE `metaobject_definitions` ADD COLUMN `hidden_fields` JSON NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `has_pages` TINYINT(1) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `address` VARCHAR(255) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `list_title` VARCHAR(255) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `entry_order` VARCHAR(64) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `list_template_suffix` VARCHAR(255) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `seo_title_key` VARCHAR(255) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `seo_description_key` VARCHAR(255) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `thumbnail_key` VARCHAR(255) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `on_storefront` TINYINT(1) NULL;
ALTER TABLE `metaobject_definitions` ADD COLUMN `translatable` TINYINT(1) NULL;
CREATE UNIQUE INDEX uq_metaobject_definitions_address ON `metaobject_definitions` (`store_id`, `address`);

UPDATE `metaobject_definitions`
   SET `on_storefront` = COALESCE(`on_storefront`, 1),
       `translatable` = COALESCE(`translatable`, 1),
       `has_pages` = COALESCE(`has_pages`, 0);

CREATE UNIQUE INDEX uq_metaobject_entries_definition_id_handle ON `metaobject_entries` (`store_id`, `definition_id`, `handle`);
ALTER TABLE `metaobject_entries` DROP INDEX `uq_metaobject_entries_scope_handle`;

CREATE TABLE IF NOT EXISTS `metaobject_definitions_translations` (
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
CREATE UNIQUE INDEX uq_metaobject_definitions_tr ON `metaobject_definitions_translations` (`store_id`, `owner_id`, `field`, `locale`);

CREATE TABLE IF NOT EXISTS `metaobject_definitions_seo` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NULL,
  `description` MEDIUMTEXT NULL,
  `canonical_url` VARCHAR(1024) NULL,
  `og_image_url` VARCHAR(1024) NULL,
  `no_index` TINYINT(1) NOT NULL DEFAULT 0,
  `no_follow` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_metaobject_definitions_seo ON `metaobject_definitions_seo` (`store_id`, `owner_id`);
