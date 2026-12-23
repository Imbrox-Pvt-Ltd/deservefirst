-- 0002 · media file versions and focal point
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Destructive changes (DROP, MODIFY, RENAME) belong here, written deliberately,
-- and follow expand → migrate → contract (§17.2): add the new shape, move the
-- data while both exist, and remove the old one in a LATER migration once
-- nothing reads it.

-- The baseline predates the media library, so an install that has only ever run
-- migrations has no `files` table. Created in its original shape, and skipped
-- where it exists; the three columns are then added in both cases.
CREATE TABLE IF NOT EXISTS `files` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `alt` VARCHAR(255) NULL,
  `mime_type` VARCHAR(255) NOT NULL,
  `size_bytes` INT NOT NULL,
  `storage_key` VARCHAR(255) NOT NULL,
  `width` INT NULL,
  `height` INT NULL,
  `status` VARCHAR(64) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY uq_files_scope_handle (`store_id`, `handle`),
  KEY idx_files_scope (`store_id`),
  KEY idx_files_scope_created (`store_id`, `created_at`, `id`)
);

ALTER TABLE `files`
  ADD COLUMN `content_version` VARCHAR(255) NULL,
  ADD COLUMN `focal_x` INT NULL,
  ADD COLUMN `focal_y` INT NULL;
