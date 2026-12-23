-- 0029 · content index runs
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- How far the value and reference indexes (0025, 0026) are built, one row a
-- store and scope. Empty means nothing is built, which is true until the job
-- that builds them has run.

CREATE TABLE IF NOT EXISTS `content_index_runs` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `scope` VARCHAR(255) NOT NULL,
  `wanted_plan` VARCHAR(255) NOT NULL,
  `built_plan` VARCHAR(255) NULL,
  `last_owner_id` VARCHAR(64) NULL,
  `done_rows` INT NULL,
  `total_rows` INT NULL,
  `repeated_values` INT NULL,
  `updated_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_content_index_runs_scope ON `content_index_runs` (`store_id`, `scope`);
