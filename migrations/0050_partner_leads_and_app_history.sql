-- 0050 · partner leads and app history
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: round3-partner. Leads start empty. An app's history starts with what the
-- installations and the released versions still know: a store that installed an
-- app twice has only its last time. The ids of those rows are made from the
-- records they come from, so the file gives the same answer when it is run twice.

CREATE TABLE IF NOT EXISTS `partner_leads` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `kind` VARCHAR(255) NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `on_platform` VARCHAR(255) NULL,
  `first_name` VARCHAR(255) NOT NULL,
  `last_name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `phone` VARCHAR(255) NULL,
  `business_name` VARCHAR(255) NOT NULL,
  `website` VARCHAR(255) NULL,
  `country_code` VARCHAR(255) NOT NULL,
  `region` VARCHAR(255) NULL,
  `opportunity` VARCHAR(255) NOT NULL,
  `note` MEDIUMTEXT NULL,
  `submitted_by` VARCHAR(64) NULL,
  `answer` MEDIUMTEXT NULL,
  `decided_by` VARCHAR(64) NULL,
  `decided_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_partner_leads_scope` (`organization_id`),
  KEY `idx_partner_leads_scope_created` (`organization_id`, `created_at`, `id`),
  UNIQUE KEY `uq_partner_leads_scope_handle` (`organization_id`, `handle`)
);

CREATE TABLE IF NOT EXISTS `app_history` (
  `id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `app_id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NULL,
  `kind` VARCHAR(255) NOT NULL,
  `detail` MEDIUMTEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_app_history_app` (`app_id`, `created_at`, `id`)
);

INSERT IGNORE INTO `app_history` (`id`, `created_at`, `app_id`, `store_id`, `kind`)
SELECT LEFT(CONCAT('in-', `id`), 64), COALESCE(`installed_at`, `created_at`), `app_id`, `store_id`, 'installed'
  FROM `app_installations`;

INSERT IGNORE INTO `app_history` (`id`, `created_at`, `app_id`, `store_id`, `kind`)
SELECT LEFT(CONCAT('un-', `id`), 64), `uninstalled_at`, `app_id`, `store_id`, 'uninstalled'
  FROM `app_installations`
 WHERE `uninstalled_at` IS NOT NULL;

INSERT IGNORE INTO `app_history` (`id`, `created_at`, `app_id`, `kind`, `detail`)
SELECT LEFT(CONCAT('ve-', `id`), 64), `released_at`, `app_id`, 'version-released', `name`
  FROM `app_versions`
 WHERE `released_at` IS NOT NULL;

ALTER TABLE `apps` ADD COLUMN `navigation_icon` MEDIUMTEXT NULL;

ALTER TABLE `partner_store_links` ADD COLUMN `transferred_at` DATETIME(3) NULL;

-- Whoever may already read every person's address and suspend them may answer
-- leads. Other operators' roles are left as they are.
UPDATE `roles`
   SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'platform.leads.manage')
 WHERE `category` = 'platform'
   AND JSON_CONTAINS(`permissions`, '"platform.users.manage"')
   AND NOT JSON_CONTAINS(`permissions`, '"platform.leads.manage"');
