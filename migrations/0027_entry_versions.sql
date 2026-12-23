-- 0027 · entry versions
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. An entry as it stood at each save, as pages and
-- posts have. Entries saved before this have none.

CREATE TABLE IF NOT EXISTS `metaobject_entry_revisions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `entry_id` VARCHAR(64) NOT NULL,
  `entry_version` INT NOT NULL,
  `display_name` VARCHAR(255) NULL,
  `values` JSON NULL,
  `author_name` VARCHAR(255) NULL,
  `reason` VARCHAR(64) NOT NULL,
  `restored_from_version` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_metaobject_entry_revisions_scope ON `metaobject_entry_revisions` (`store_id`);
CREATE INDEX idx_metaobject_entry_revisions_scope_created ON `metaobject_entry_revisions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_metaobject_entry_revisions_scope_handle ON `metaobject_entry_revisions` (`store_id`, `handle`);
CREATE INDEX idx_metaobject_entry_revisions_entry ON `metaobject_entry_revisions` (`store_id`, `entry_id`, `entry_version`);
