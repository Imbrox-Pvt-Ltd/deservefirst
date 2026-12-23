-- 0010 · mail_messages
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: mail. Email waiting to be delivered, and what became of it. The content
-- is encrypted and is emptied when a message is finished with. Additive only.

CREATE TABLE IF NOT EXISTS `mail_messages` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `kind` VARCHAR(255) NULL,
  `recipient` VARCHAR(255) NOT NULL,
  `sealed_content` MEDIUMTEXT NULL,
  `metadata` JSON NULL,
  `status` VARCHAR(64) NULL,
  `attempts` INT NULL,
  `next_attempt_at` DATETIME(3) NULL,
  `claim_token` VARCHAR(255) NULL,
  `claimed_until` DATETIME(3) NULL,
  `body_started_at` DATETIME(3) NULL,
  `error_code` VARCHAR(255) NULL,
  `error` MEDIUMTEXT NULL,
  `response_status` INT NULL,
  `expires_at` DATETIME(3) NULL,
  `finished_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_mail_messages_handle ON `mail_messages` (`handle`);
CREATE INDEX idx_mail_messages_due ON `mail_messages` (`status`, `next_attempt_at`);
CREATE INDEX idx_mail_messages_claims ON `mail_messages` (`status`, `claimed_until`);
CREATE INDEX idx_mail_messages_finished ON `mail_messages` (`finished_at`);
