-- 0044 · file folders
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: ui-api-lists. Folders of the media library, and the folder each file lies
-- in. Empty is the top of the library, which is where every file is now.

CREATE TABLE IF NOT EXISTS `file_folders` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `name` VARCHAR(255) NOT NULL,
  `parent_id` VARCHAR(64) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_file_folders_scope` (`store_id`),
  KEY `idx_file_folders_scope_created` (`store_id`, `created_at`, `id`),
  UNIQUE KEY `uq_file_folders_scope_handle` (`store_id`, `handle`)
);
ALTER TABLE `files` ADD COLUMN `folder_id` VARCHAR(64) NULL;
CREATE INDEX idx_files_folder ON `files` (`store_id`, `folder_id`);
