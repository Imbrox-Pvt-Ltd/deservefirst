-- 0048 · store notifications
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- What a store decided about the emails it sends, and the colleagues told
-- besides it. Both start empty: every email goes out as it did, in the
-- platform's words, to the store's own address.

CREATE TABLE IF NOT EXISTS `store_notifications` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `enabled` TINYINT(1) NULL,
  `subject` VARCHAR(255) NULL,
  `body` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_store_notifications_scope` (`store_id`),
  KEY `idx_store_notifications_scope_created` (`store_id`, `created_at`, `id`),
  UNIQUE KEY `uq_store_notifications_scope_handle` (`store_id`, `handle`)
);

CREATE TABLE IF NOT EXISTS `store_notification_recipients` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `user_id` VARCHAR(64) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_store_notification_recipients_scope` (`store_id`),
  KEY `idx_store_notification_recipients_scope_created` (`store_id`, `created_at`, `id`),
  UNIQUE KEY `uq_store_notification_recipients_scope_handle` (`store_id`, `handle`)
);
