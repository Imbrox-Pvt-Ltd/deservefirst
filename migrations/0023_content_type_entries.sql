-- 0023 · content type entries
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. An entry gains what a post has: a date, an
-- author, a template and a search listing. Its name and its plain text are kept
-- beside its values, so a list can sort and a search can look.
--
-- An entry readers can see today was published at some time nobody recorded; it
-- is dated when it was made. Its plain text is filled in when it is next saved.

ALTER TABLE `metaobject_entries` ADD COLUMN `display_name` VARCHAR(255) NULL;
ALTER TABLE `metaobject_entries` ADD COLUMN `search_text` MEDIUMTEXT NULL;
ALTER TABLE `metaobject_entries` ADD COLUMN `published_at` DATETIME(3) NULL;
ALTER TABLE `metaobject_entries` ADD COLUMN `announced_at` DATETIME(3) NULL;
ALTER TABLE `metaobject_entries` ADD COLUMN `author_user_id` VARCHAR(64) NULL;
ALTER TABLE `metaobject_entries` ADD COLUMN `author_name` VARCHAR(255) NULL;
ALTER TABLE `metaobject_entries` ADD COLUMN `template_suffix` VARCHAR(255) NULL;

UPDATE `metaobject_entries`
   SET `published_at` = `created_at`, `announced_at` = `created_at`
 WHERE `status` = 'published' AND `published_at` IS NULL;

UPDATE `metaobject_entries` e
  JOIN `metaobject_definitions` d ON d.`store_id` = e.`store_id` AND d.`id` = e.`definition_id`
   SET e.`display_name` = LEFT(JSON_UNQUOTE(JSON_EXTRACT(e.`values`, CONCAT('$."', d.`display_name_key`, '"'))), 255)
 WHERE e.`display_name` IS NULL
   AND d.`display_name_key` IS NOT NULL
   AND JSON_TYPE(JSON_EXTRACT(e.`values`, CONCAT('$."', d.`display_name_key`, '"'))) = 'STRING';

CREATE INDEX idx_metaobject_entries_shown ON `metaobject_entries` (`store_id`, `definition_id`, `status`, `published_at`, `id`);
CREATE INDEX idx_metaobject_entries_named ON `metaobject_entries` (`store_id`, `definition_id`, `display_name`, `id`);
CREATE INDEX idx_metaobject_entries_changed ON `metaobject_entries` (`store_id`, `definition_id`, `updated_at`, `id`);
CREATE INDEX idx_metaobject_entries_due ON `metaobject_entries` (`store_id`, `status`, `announced_at`, `published_at`);

CREATE TABLE IF NOT EXISTS `metaobject_entries_seo` (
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
CREATE UNIQUE INDEX uq_metaobject_entries_seo ON `metaobject_entries_seo` (`store_id`, `owner_id`);
