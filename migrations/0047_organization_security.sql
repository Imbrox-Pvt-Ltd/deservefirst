-- 0047 · an organization's security rules
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: round3-security. The addresses an organization lets in, what was done
-- about access there, and whether a second step was given in a session.
--
-- Nobody's session is marked: which of them gave a code was never written down.
-- It matters only where an organization comes to require it, and there somebody
-- who is signed in already signs in once more.

CREATE TABLE IF NOT EXISTS `network_policies` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `name` VARCHAR(255) NOT NULL,
  `allowed_addresses` JSON NULL,
  `applies_to` VARCHAR(64) NOT NULL,
  `enabled` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_network_policies_scope` (`organization_id`),
  KEY `idx_network_policies_scope_created` (`organization_id`, `created_at`, `id`),
  UNIQUE KEY `uq_network_policies_scope_handle` (`organization_id`, `handle`)
);

CREATE TABLE IF NOT EXISTS `organization_activity` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `actor_id` VARCHAR(64) NULL,
  `action` VARCHAR(255) NOT NULL,
  `subject` VARCHAR(255) NULL,
  `ip_address` VARCHAR(255) NULL,
  `device_label` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_organization_activity_scope` (`organization_id`),
  KEY `idx_organization_activity_scope_created` (`organization_id`, `created_at`, `id`),
  UNIQUE KEY `uq_organization_activity_scope_handle` (`organization_id`, `handle`)
);

ALTER TABLE `sessions` ADD COLUMN `second_step` TINYINT(1) NULL;
ALTER TABLE `login_flows` ADD COLUMN `second_step` TINYINT(1) NULL;
