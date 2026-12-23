-- 0028 · content imports
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. A file of entries, whether somebody confirmed it,
-- and what it did to each entry so that it can be undone.

CREATE TABLE IF NOT EXISTS `content_imports` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `definition_id` VARCHAR(64) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `state` VARCHAR(64) NOT NULL,
  `source` MEDIUMTEXT NULL,
  `column_map` JSON NULL,
  `total_rows` INT NULL,
  `created_rows` INT NULL,
  `updated_rows` INT NULL,
  `failed_rows` INT NULL,
  `problems` JSON NULL,
  `user_id` VARCHAR(64) NULL,
  `user_name` VARCHAR(255) NULL,
  `confirmed_at` DATETIME(3) NULL,
  `finished_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_content_imports_scope ON `content_imports` (`store_id`);
CREATE INDEX idx_content_imports_scope_created ON `content_imports` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_content_imports_scope_handle ON `content_imports` (`store_id`, `handle`);
CREATE INDEX idx_content_imports_state ON `content_imports` (`store_id`, `state`, `created_at`);

CREATE TABLE IF NOT EXISTS `content_import_rows` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `import_id` VARCHAR(64) NOT NULL,
  `row_number` INT NOT NULL,
  `entry_id` VARCHAR(64) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `entry_version` INT NOT NULL,
  `previous` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_content_import_rows_run ON `content_import_rows` (`store_id`, `import_id`, `row_number`);
