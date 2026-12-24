-- 0043 · list views
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: ui-api-lists. How a person looks at a list of a store, saved under a name.
-- It starts empty. The indexes are part of the table, so the file can run where
-- `db:sync` made it already.

CREATE TABLE IF NOT EXISTS `list_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `user_id` VARCHAR(64) NOT NULL,
  `list_key` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `content` JSON NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_list_views_scope` (`store_id`),
  KEY `idx_list_views_scope_created` (`store_id`, `created_at`, `id`),
  UNIQUE KEY `uq_list_views_scope_handle` (`store_id`, `handle`),
  KEY `idx_list_views_mine` (`store_id`, `user_id`, `list_key`)
);
