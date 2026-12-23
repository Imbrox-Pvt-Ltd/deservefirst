-- 0026 · reference index
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. What each record points at through its fields. The
-- rows of records that exist already are written by the job that builds them, as
-- the values are read by their type and not by this file.

CREATE TABLE IF NOT EXISTS `content_references` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `owner_kind` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field_key` VARCHAR(255) NOT NULL,
  `position` INT NOT NULL,
  `target_kind` VARCHAR(64) NOT NULL,
  `target_id` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_content_references_target ON `content_references` (`store_id`, `target_kind`, `target_id`);
CREATE INDEX idx_content_references_owner ON `content_references` (`store_id`, `owner_id`);
