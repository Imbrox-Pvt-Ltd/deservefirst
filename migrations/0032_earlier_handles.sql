-- 0032 · earlier handles
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-qa2-content. What a blog, post, page or menu was called before it
-- was renamed, so a theme that names it by the old handle still finds it. It
-- starts empty: names given up before today are not known. The indexes are part
-- of the table, so the file can run where `db:sync` made it already.

CREATE TABLE IF NOT EXISTS `earlier_handles` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `kind` VARCHAR(255) NOT NULL,
  `scope` VARCHAR(255) NOT NULL,
  `was` VARCHAR(255) NOT NULL,
  `subject_id` VARCHAR(255) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_earlier_handles_scope` (`store_id`),
  KEY `idx_earlier_handles_scope_created` (`store_id`, `created_at`, `id`),
  UNIQUE KEY `uq_earlier_handles_scope_handle` (`store_id`, `handle`),
  KEY `idx_earlier_handles_was` (`store_id`, `kind`, `was`),
  KEY `idx_earlier_handles_subject` (`store_id`, `kind`, `subject_id`)
);
