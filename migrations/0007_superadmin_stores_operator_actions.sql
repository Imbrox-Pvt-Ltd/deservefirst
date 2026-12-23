-- 0007 · superadmin_stores_operator_actions
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Destructive changes (DROP, MODIFY, RENAME) belong here, written deliberately,
-- and follow expand → migrate → contract (§17.2): add the new shape, move the
-- data while both exist, and remove the old one in a LATER migration once
-- nothing reads it.

CREATE TABLE IF NOT EXISTS `operator_actions` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `actor_id` VARCHAR(64) NOT NULL,
  `action` VARCHAR(255) NOT NULL,
  `subject_type` VARCHAR(64) NOT NULL,
  `subject_id` VARCHAR(255) NOT NULL,
  `reason` MEDIUMTEXT NOT NULL,
  `from_status` VARCHAR(255) NULL,
  `to_status` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_operator_actions_handle ON `operator_actions` (`handle`);

-- The one question asked of this table: one subject's history, newest first.
CREATE INDEX idx_operator_actions_subject ON `operator_actions` (`subject_type`, `subject_id`, `created_at`);
