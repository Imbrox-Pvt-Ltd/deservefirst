-- 0002 · baseline catch up
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- 0001 was not kept up while tables were added to the manifests, so a database
-- built by `platform migrate` alone had no blogs, orders, themes or files.
-- This is every difference between 0001 and the manifests as they stood just
-- before the first release's own changes, written by `migrate:generate`.
-- A database made by `db:sync` before this file existed already has all of it:
-- record 0001 and 0002 with `migrate:mark`, then migrate.

CREATE TABLE IF NOT EXISTS `metafield_definitions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `owner_entity` VARCHAR(255) NOT NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` MEDIUMTEXT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `validation` JSON NULL,
  `storefront_access` VARCHAR(64) NULL,
  `admin_access` VARCHAR(64) NULL,
  `source` VARCHAR(64) NULL,
  `category_id` VARCHAR(255) NULL,
  `translatable` TINYINT(1) NULL,
  `pinned` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_metafield_definitions_scope ON `metafield_definitions` (`store_id`);
CREATE INDEX idx_metafield_definitions_scope_created ON `metafield_definitions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_metafield_definitions_scope_handle ON `metafield_definitions` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `metafield_definitions_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_metafield_definitions_tl ON `metafield_definitions_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `webhook_subscriptions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `event_type` VARCHAR(255) NOT NULL,
  `url` VARCHAR(255) NOT NULL,
  `app_id` VARCHAR(255) NULL,
  `secret` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NULL,
  `consecutive_failures` INT NULL,
  `disabled_reason` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_webhook_subscriptions_scope ON `webhook_subscriptions` (`store_id`);
CREATE INDEX idx_webhook_subscriptions_scope_created ON `webhook_subscriptions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_webhook_subscriptions_scope_handle ON `webhook_subscriptions` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `webhook_subscriptions_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_webhook_subscriptions_tl ON `webhook_subscriptions_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `webhook_deliveries` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `subscription_id` VARCHAR(64) NULL,
  `event_id` VARCHAR(255) NULL,
  `event_type` VARCHAR(255) NULL,
  `payload` MEDIUMTEXT NULL,
  `status` VARCHAR(64) NULL,
  `attempts` INT NULL,
  `response_status` INT NULL,
  `error` MEDIUMTEXT NULL,
  `next_attempt_at` DATETIME(3) NULL,
  `delivered_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_webhook_deliveries_scope ON `webhook_deliveries` (`store_id`);
CREATE INDEX idx_webhook_deliveries_scope_created ON `webhook_deliveries` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_webhook_deliveries_scope_handle ON `webhook_deliveries` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `apps` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `partner_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NULL,
  `distribution` VARCHAR(64) NULL,
  `app_url` VARCHAR(255) NULL,
  `redirect_uris` JSON NULL,
  `requested_scopes` JSON NULL,
  `client_id` VARCHAR(255) NULL,
  `client_secret_hash` VARCHAR(255) NULL,
  `webhook_url` VARCHAR(255) NULL,
  `webhook_secret` VARCHAR(255) NULL,
  `suspended_reason` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_apps_handle ON `apps` (`handle`);
CREATE TABLE IF NOT EXISTS `apps_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_apps_tl ON `apps_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `app_installations` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(64) NULL,
  `store_id` VARCHAR(64) NULL,
  `status` VARCHAR(64) NULL,
  `granted_scopes` JSON NULL,
  `version_id` VARCHAR(255) NULL,
  `installed_at` DATETIME(3) NULL,
  `uninstalled_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_installations_handle ON `app_installations` (`handle`);
CREATE TABLE IF NOT EXISTS `app_installations_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_app_installations_tl ON `app_installations_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `app_authorization_codes` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `code` VARCHAR(255) NULL,
  `app_id` VARCHAR(64) NULL,
  `store_id` VARCHAR(64) NULL,
  `user_id` VARCHAR(64) NULL,
  `redirect_uri` VARCHAR(255) NULL,
  `scopes` JSON NULL,
  `token_type` VARCHAR(64) NULL,
  `state` MEDIUMTEXT NULL,
  `code_challenge` VARCHAR(255) NULL,
  `code_challenge_method` VARCHAR(255) NULL,
  `expires_at` DATETIME(3) NULL,
  `used_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_authorization_codes_handle ON `app_authorization_codes` (`handle`);
CREATE TABLE IF NOT EXISTS `app_tokens` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `app_id` VARCHAR(64) NULL,
  `store_id` VARCHAR(64) NULL,
  `token_type` VARCHAR(64) NULL,
  `user_id` VARCHAR(64) NULL,
  `token_hash` VARCHAR(255) NULL,
  `scopes` JSON NULL,
  `expires_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_tokens_handle ON `app_tokens` (`handle`);
CREATE TABLE IF NOT EXISTS `app_automation_tokens` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(64) NULL,
  `partner_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `token_hash` VARCHAR(255) NULL,
  `capabilities` JSON NULL,
  `last_used_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_automation_tokens_handle ON `app_automation_tokens` (`handle`);
CREATE TABLE IF NOT EXISTS `app_automation_tokens_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_app_automation_tokens_tl ON `app_automation_tokens_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `app_versions` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NULL,
  `status` VARCHAR(64) NULL,
  `scopes` JSON NULL,
  `redirect_uris` JSON NULL,
  `app_url` VARCHAR(255) NULL,
  `webhook_api_version` VARCHAR(255) NULL,
  `released_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_versions_handle ON `app_versions` (`handle`);
CREATE TABLE IF NOT EXISTS `app_versions_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_app_versions_tl ON `app_versions_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `app_request_logs` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `app_id` VARCHAR(64) NULL,
  `store_id` VARCHAR(64) NULL,
  `type` VARCHAR(255) NULL,
  `method` VARCHAR(255) NULL,
  `path` VARCHAR(255) NULL,
  `status` INT NULL,
  `duration_ms` INT NULL,
  `api_version` VARCHAR(255) NULL,
  `deprecation` MEDIUMTEXT NULL,
  `at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_request_logs_handle ON `app_request_logs` (`handle`);
CREATE TABLE IF NOT EXISTS `app_scope_approvals` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(64) NULL,
  `scope` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NULL,
  `decided_by` VARCHAR(64) NULL,
  `reason` MEDIUMTEXT NULL,
  `decided_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_app_scope_approvals_handle ON `app_scope_approvals` (`handle`);
CREATE TABLE IF NOT EXISTS `app_scope_approvals_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_app_scope_approvals_tl ON `app_scope_approvals_timeline` (`store_id`, `owner_id`, `created_at`);
ALTER TABLE `login_flows` ADD COLUMN `intent` VARCHAR(64) NULL;
CREATE TABLE IF NOT EXISTS `verification_tokens` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `user_id` VARCHAR(64) NULL,
  `purpose` VARCHAR(64) NULL,
  `token_hash` VARCHAR(255) NULL,
  `status` VARCHAR(64) NULL,
  `expires_at` DATETIME(3) NULL,
  `used_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_verification_tokens_handle ON `verification_tokens` (`handle`);
ALTER TABLE `stores` ADD COLUMN `contact_email` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `contact_phone` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `address_line1` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `address_line2` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `address_city` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `address_province` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `address_postal_code` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `address_country_code` VARCHAR(255) NULL;
ALTER TABLE `stores` ADD COLUMN `locales` JSON NULL;
CREATE TABLE IF NOT EXISTS `partners` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NULL,
  `payout_currency` VARCHAR(255) NULL,
  `website_url` VARCHAR(255) NULL,
  `owner_user_id` VARCHAR(64) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_partners_handle ON `partners` (`handle`);
CREATE TABLE IF NOT EXISTS `partners_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_partners_tl ON `partners_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `partner_staff` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `partner_id` VARCHAR(64) NULL,
  `user_id` VARCHAR(64) NULL,
  `role` VARCHAR(64) NULL,
  `status` VARCHAR(64) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_partner_staff_handle ON `partner_staff` (`handle`);
CREATE TABLE IF NOT EXISTS `partner_staff_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_partner_staff_tl ON `partner_staff_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `partner_store_links` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `partner_id` VARCHAR(64) NULL,
  `store_id` VARCHAR(64) NULL,
  `status` VARCHAR(64) NULL,
  `access_level` VARCHAR(64) NULL,
  `permissions` JSON NULL,
  `created_by_partner` TINYINT(1) NULL,
  `requested_at` DATETIME(3) NULL,
  `decided_at` DATETIME(3) NULL,
  `revoked_reason` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_partner_store_links_handle ON `partner_store_links` (`handle`);
CREATE TABLE IF NOT EXISTS `partner_store_links_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_partner_store_links_tl ON `partner_store_links_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `app_charges` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(64) NULL,
  `kind` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NULL,
  `price_amount_minor` BIGINT NULL,
  `price_currency` CHAR(3) NULL,
  `interval` VARCHAR(64) NULL,
  `capped_amount_amount_minor` BIGINT NULL,
  `capped_amount_currency` CHAR(3) NULL,
  `balance_used_amount_minor` BIGINT NULL,
  `balance_used_currency` CHAR(3) NULL,
  `trial_days` INT NULL,
  `activated_at` DATETIME(3) NULL,
  `current_period_end` DATETIME(3) NULL,
  `cancelled_at` DATETIME(3) NULL,
  `is_test` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_app_charges_scope ON `app_charges` (`store_id`);
CREATE INDEX idx_app_charges_scope_created ON `app_charges` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_app_charges_scope_handle ON `app_charges` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `app_charges_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_app_charges_tl ON `app_charges_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `function_deployments` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(64) NULL,
  `point` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `wasm_base64` MEDIUMTEXT NULL,
  `timeout_ms` INT NULL,
  `memory_pages` INT NULL,
  `status` VARCHAR(64) NULL,
  `disabled_reason` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_function_deployments_handle ON `function_deployments` (`handle`);
CREATE TABLE IF NOT EXISTS `function_deployments_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_function_deployments_tl ON `function_deployments_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `themes` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `role` VARCHAR(64) NULL,
  `source_kind` VARCHAR(64) NULL,
  `source_ref` VARCHAR(255) NOT NULL,
  `theme_version` VARCHAR(255) NULL,
  `author` VARCHAR(255) NULL,
  `published_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_themes_scope ON `themes` (`store_id`);
CREATE INDEX idx_themes_scope_created ON `themes` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_themes_scope_handle ON `themes` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `themes_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_themes_tl ON `themes_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `url_redirects` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `path` VARCHAR(255) NULL,
  `target` VARCHAR(255) NULL,
  `created_by_system` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_url_redirects_scope ON `url_redirects` (`store_id`);
CREATE INDEX idx_url_redirects_scope_created ON `url_redirects` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_url_redirects_scope_handle ON `url_redirects` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `url_redirects_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_url_redirects_tl ON `url_redirects_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `theme_versions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `theme_id` VARCHAR(64) NULL,
  `version_ref` VARCHAR(255) NOT NULL,
  `published_at` DATETIME(3) NULL,
  `published_by` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_theme_versions_scope ON `theme_versions` (`store_id`);
CREATE INDEX idx_theme_versions_scope_created ON `theme_versions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_theme_versions_scope_handle ON `theme_versions` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `theme_drafts` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `theme_id` VARCHAR(64) NULL,
  `template_path` VARCHAR(255) NOT NULL,
  `document` JSON NULL,
  `document_version` INT NULL,
  `updated_by` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_theme_drafts_scope ON `theme_drafts` (`store_id`);
CREATE INDEX idx_theme_drafts_scope_created ON `theme_drafts` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_theme_drafts_scope_handle ON `theme_drafts` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `contact_messages` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `email` VARCHAR(255) NULL,
  `name` VARCHAR(255) NULL,
  `body` MEDIUMTEXT NULL,
  `status` VARCHAR(64) NULL,
  `source_path` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_contact_messages_scope ON `contact_messages` (`store_id`);
CREATE INDEX idx_contact_messages_scope_created ON `contact_messages` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_contact_messages_scope_handle ON `contact_messages` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `contact_messages_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_contact_messages_tl ON `contact_messages_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `store_domains` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `host` VARCHAR(255) NULL,
  `role` VARCHAR(64) NULL,
  `status` VARCHAR(64) NULL,
  `reaches_us` TINYINT(1) NULL,
  `verified_at` DATETIME(3) NULL,
  `last_checked_at` DATETIME(3) NULL,
  `verification_token` VARCHAR(255) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_store_domains_scope ON `store_domains` (`store_id`);
CREATE INDEX idx_store_domains_scope_created ON `store_domains` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_store_domains_scope_handle ON `store_domains` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `store_domains_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_store_domains_tl ON `store_domains_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `ad_campaigns` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `app_id` VARCHAR(64) NOT NULL,
  `placement` VARCHAR(64) NOT NULL,
  `status` VARCHAR(64) NOT NULL,
  `starts_on` DATETIME(3) NULL,
  `ends_on` DATETIME(3) NULL,
  `note` MEDIUMTEXT NULL,
  `decision_reason` MEDIUMTEXT NULL,
  `decided_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_ad_campaigns_scope ON `ad_campaigns` (`organization_id`);
CREATE INDEX idx_ad_campaigns_scope_created ON `ad_campaigns` (`organization_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_ad_campaigns_scope_handle ON `ad_campaigns` (`organization_id`, `handle`);
CREATE TABLE IF NOT EXISTS `ad_campaigns_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_ad_campaigns_tl ON `ad_campaigns_timeline` (`store_id`, `owner_id`, `created_at`);
ALTER TABLE `product_variants` ADD COLUMN `unit_quantity_value` DECIMAL(18,4) NULL;
ALTER TABLE `product_variants` ADD COLUMN `unit_quantity_unit` VARCHAR(255) NULL;
ALTER TABLE `product_variants` ADD COLUMN `unit_reference_value` DECIMAL(18,4) NULL;
ALTER TABLE `product_variants` ADD COLUMN `unit_reference_unit` VARCHAR(255) NULL;
CREATE TABLE IF NOT EXISTS `product_images` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `product_id` VARCHAR(64) NULL,
  `src` VARCHAR(255) NOT NULL,
  `width` INT NULL,
  `height` INT NULL,
  `alt` VARCHAR(255) NULL,
  `position` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_product_images_scope ON `product_images` (`store_id`);
CREATE INDEX idx_product_images_scope_created ON `product_images` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_product_images_scope_handle ON `product_images` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `product_images_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_product_images_tl ON `product_images_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `catalogs` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` MEDIUMTEXT NULL,
  `status` VARCHAR(64) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_catalogs_scope ON `catalogs` (`organization_id`);
CREATE INDEX idx_catalogs_scope_created ON `catalogs` (`organization_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_catalogs_scope_handle ON `catalogs` (`organization_id`, `handle`);
CREATE TABLE IF NOT EXISTS `catalogs_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_catalogs_tl ON `catalogs_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `catalogs_translations` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field` VARCHAR(255) NOT NULL,
  `locale` VARCHAR(35) NOT NULL,
  `value` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `outdated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_catalogs_tr ON `catalogs_translations` (`store_id`, `owner_id`, `field`, `locale`);
CREATE TABLE IF NOT EXISTS `catalog_adoptions` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `catalog_id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(255) NOT NULL,
  `store_name` VARCHAR(255) NULL,
  `created_count` INT NULL,
  `skipped_count` INT NULL,
  `repriced_count` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_catalog_adoptions_scope ON `catalog_adoptions` (`organization_id`);
CREATE INDEX idx_catalog_adoptions_scope_created ON `catalog_adoptions` (`organization_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_catalog_adoptions_scope_handle ON `catalog_adoptions` (`organization_id`, `handle`);
CREATE TABLE IF NOT EXISTS `catalog_items` (
  `id` VARCHAR(64) NOT NULL,
  `organization_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `catalog_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `sku` VARCHAR(255) NULL,
  `price_amount` VARCHAR(255) NULL,
  `price_currency` VARCHAR(255) NULL,
  `note` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_catalog_items_scope ON `catalog_items` (`organization_id`);
CREATE INDEX idx_catalog_items_scope_created ON `catalog_items` (`organization_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_catalog_items_scope_handle ON `catalog_items` (`organization_id`, `handle`);
CREATE TABLE IF NOT EXISTS `checkouts` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `token` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NULL,
  `currency` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NULL,
  `shipping_address` JSON NULL,
  `chosen_rate` JSON NULL,
  `payment_provider_id` VARCHAR(255) NULL,
  `discount_code` VARCHAR(255) NULL,
  `discount_total_amount_minor` BIGINT NULL,
  `discount_total_currency` CHAR(3) NULL,
  `gift_card_id` VARCHAR(255) NULL,
  `gift_card_last_four` VARCHAR(255) NULL,
  `gift_card_total_amount_minor` BIGINT NULL,
  `gift_card_total_currency` CHAR(3) NULL,
  `tax_total_amount_minor` BIGINT NULL,
  `tax_total_currency` CHAR(3) NULL,
  `tax_source` VARCHAR(255) NULL,
  `request_id` VARCHAR(255) NULL,
  `order_id` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_checkouts_scope ON `checkouts` (`store_id`);
CREATE INDEX idx_checkouts_scope_created ON `checkouts` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_checkouts_scope_handle ON `checkouts` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `checkouts_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_checkouts_mf ON `checkouts_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `checkouts_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_checkouts_tag ON `checkouts_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `checkouts_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_checkouts_tl ON `checkouts_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `checkouts_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_checkouts_sv ON `checkouts_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `checkout_lines` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `checkout_id` VARCHAR(64) NULL,
  `product_id` VARCHAR(64) NULL,
  `variant_id` VARCHAR(64) NULL,
  `title` VARCHAR(255) NULL,
  `sku` VARCHAR(255) NULL,
  `quantity` INT NULL,
  `unit_price_amount_minor` BIGINT NULL,
  `unit_price_currency` CHAR(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_checkout_lines_scope ON `checkout_lines` (`store_id`);
CREATE INDEX idx_checkout_lines_scope_created ON `checkout_lines` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_checkout_lines_scope_handle ON `checkout_lines` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `checkout_lines_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_checkout_lines_mf ON `checkout_lines_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `checkout_lines_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_checkout_lines_tag ON `checkout_lines_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `checkout_lines_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_checkout_lines_tl ON `checkout_lines_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `checkout_lines_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_checkout_lines_sv ON `checkout_lines_saved_views` (`store_id`, `position`);
ALTER TABLE `pages` ADD COLUMN `scheduled_at` DATETIME(3) NULL;
CREATE TABLE IF NOT EXISTS `page_revisions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `page_id` VARCHAR(255) NOT NULL,
  `page_version` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NULL,
  `author_name` VARCHAR(255) NULL,
  `reason` VARCHAR(64) NOT NULL,
  `restored_from_version` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_page_revisions_scope ON `page_revisions` (`store_id`);
CREATE INDEX idx_page_revisions_scope_created ON `page_revisions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_page_revisions_scope_handle ON `page_revisions` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `policies` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `policy_type` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_policies_scope ON `policies` (`store_id`);
CREATE INDEX idx_policies_scope_created ON `policies` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_policies_scope_handle ON `policies` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `policies_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_policies_mf ON `policies_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `policies_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_policies_tag ON `policies_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `policies_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_policies_tl ON `policies_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `policies_translations` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field` VARCHAR(255) NOT NULL,
  `locale` VARCHAR(35) NOT NULL,
  `value` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `outdated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_policies_tr ON `policies_translations` (`store_id`, `owner_id`, `field`, `locale`);
CREATE TABLE IF NOT EXISTS `policies_seo` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NULL,
  `description` MEDIUMTEXT NULL,
  `canonical_url` VARCHAR(1024) NULL,
  `og_image_url` VARCHAR(1024) NULL,
  `no_index` TINYINT(1) NOT NULL DEFAULT 0,
  `no_follow` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_policies_seo ON `policies_seo` (`store_id`, `owner_id`);
CREATE TABLE IF NOT EXISTS `policies_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_policies_sv ON `policies_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `menus` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `title` VARCHAR(255) NOT NULL,
  `items` JSON NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_menus_scope ON `menus` (`store_id`);
CREATE INDEX idx_menus_scope_created ON `menus` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_menus_scope_handle ON `menus` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `menus_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_menus_tag ON `menus_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `menus_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_menus_tl ON `menus_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `menus_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_menus_sv ON `menus_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `blogs` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `title` VARCHAR(255) NOT NULL,
  `comment_policy` VARCHAR(64) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blogs_scope ON `blogs` (`store_id`);
CREATE INDEX idx_blogs_scope_created ON `blogs` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_blogs_scope_handle ON `blogs` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `blogs_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blogs_mf ON `blogs_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `blogs_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blogs_tag ON `blogs_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `blogs_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blogs_tl ON `blogs_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `blogs_translations` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field` VARCHAR(255) NOT NULL,
  `locale` VARCHAR(35) NOT NULL,
  `value` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `outdated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blogs_tr ON `blogs_translations` (`store_id`, `owner_id`, `field`, `locale`);
CREATE TABLE IF NOT EXISTS `blogs_seo` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NULL,
  `description` MEDIUMTEXT NULL,
  `canonical_url` VARCHAR(1024) NULL,
  `og_image_url` VARCHAR(1024) NULL,
  `no_index` TINYINT(1) NOT NULL DEFAULT 0,
  `no_follow` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blogs_seo ON `blogs_seo` (`store_id`, `owner_id`);
CREATE TABLE IF NOT EXISTS `blogs_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blogs_sv ON `blogs_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `blog_posts` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `blog_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NULL,
  `excerpt` MEDIUMTEXT NULL,
  `author` VARCHAR(255) NULL,
  `status` VARCHAR(64) NULL,
  `published_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blog_posts_scope ON `blog_posts` (`store_id`);
CREATE INDEX idx_blog_posts_scope_created ON `blog_posts` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_blog_posts_scope_handle ON `blog_posts` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `blog_posts_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blog_posts_mf ON `blog_posts_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `blog_posts_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blog_posts_tag ON `blog_posts_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `blog_posts_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blog_posts_tl ON `blog_posts_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `blog_posts_translations` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field` VARCHAR(255) NOT NULL,
  `locale` VARCHAR(35) NOT NULL,
  `value` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `outdated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blog_posts_tr ON `blog_posts_translations` (`store_id`, `owner_id`, `field`, `locale`);
CREATE TABLE IF NOT EXISTS `blog_posts_seo` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NULL,
  `description` MEDIUMTEXT NULL,
  `canonical_url` VARCHAR(1024) NULL,
  `og_image_url` VARCHAR(1024) NULL,
  `no_index` TINYINT(1) NOT NULL DEFAULT 0,
  `no_follow` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_blog_posts_seo ON `blog_posts_seo` (`store_id`, `owner_id`);
CREATE TABLE IF NOT EXISTS `blog_posts_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blog_posts_sv ON `blog_posts_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `companies` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `external_id` VARCHAR(255) NULL,
  `status` VARCHAR(64) NULL,
  `note` MEDIUMTEXT NULL,
  `locations` JSON NULL,
  `contacts` JSON NULL,
  `location_count` INT NULL,
  `contact_count` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_companies_scope ON `companies` (`store_id`);
CREATE INDEX idx_companies_scope_created ON `companies` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_companies_scope_handle ON `companies` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `companies_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_companies_mf ON `companies_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `companies_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_companies_tag ON `companies_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `companies_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_companies_tl ON `companies_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `companies_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_companies_sv ON `companies_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `offline_shipping_rates` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `code` VARCHAR(255) NOT NULL,
  `description` MEDIUMTEXT NULL,
  `basis` VARCHAR(64) NULL,
  `price_amount_minor` BIGINT NULL,
  `price_currency` CHAR(3) NULL,
  `countries` JSON NULL,
  `min_value` DECIMAL(18,4) NULL,
  `max_value` DECIMAL(18,4) NULL,
  `active` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_offline_shipping_rates_scope ON `offline_shipping_rates` (`store_id`);
CREATE INDEX idx_offline_shipping_rates_scope_created ON `offline_shipping_rates` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_offline_shipping_rates_scope_handle ON `offline_shipping_rates` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `offline_shipping_rates_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_offline_shipping_rates_mf ON `offline_shipping_rates_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `offline_shipping_rates_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_offline_shipping_rates_tag ON `offline_shipping_rates_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `offline_shipping_rates_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_offline_shipping_rates_tl ON `offline_shipping_rates_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `offline_shipping_rates_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_offline_shipping_rates_sv ON `offline_shipping_rates_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `discounts` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `code` VARCHAR(255) NOT NULL,
  `kind` VARCHAR(64) NOT NULL,
  `value` INT NOT NULL,
  `currency` VARCHAR(255) NULL,
  `status` VARCHAR(64) NOT NULL,
  `starts_at` DATETIME(3) NULL,
  `ends_at` DATETIME(3) NULL,
  `minimum_subtotal_minor` INT NULL,
  `usage_limit` INT NULL,
  `usage_count` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_discounts_scope ON `discounts` (`store_id`);
CREATE INDEX idx_discounts_scope_created ON `discounts` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_discounts_scope_handle ON `discounts` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `discounts_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_discounts_tl ON `discounts_timeline` (`store_id`, `owner_id`, `created_at`);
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
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_files_scope ON `files` (`store_id`);
CREATE INDEX idx_files_scope_created ON `files` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_files_scope_handle ON `files` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `files_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_files_tl ON `files_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `files_translations` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field` VARCHAR(255) NOT NULL,
  `locale` VARCHAR(35) NOT NULL,
  `value` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(255) NOT NULL,
  `outdated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_files_tr ON `files_translations` (`store_id`, `owner_id`, `field`, `locale`);
CREATE TABLE IF NOT EXISTS `gift_cards` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `last_four` VARCHAR(255) NOT NULL,
  `code_hash` VARCHAR(255) NOT NULL,
  `initial_balance_minor` INT NOT NULL,
  `balance_minor` INT NOT NULL,
  `currency` VARCHAR(255) NOT NULL,
  `status` VARCHAR(64) NOT NULL,
  `expires_at` DATETIME(3) NULL,
  `customer_id` VARCHAR(64) NULL,
  `note` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_gift_cards_scope ON `gift_cards` (`store_id`);
CREATE INDEX idx_gift_cards_scope_created ON `gift_cards` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_gift_cards_scope_handle ON `gift_cards` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `gift_cards_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_gift_cards_tl ON `gift_cards_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `gift_card_ledger` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `card_id` VARCHAR(64) NOT NULL,
  `entry_id` VARCHAR(255) NOT NULL,
  `kind` VARCHAR(64) NOT NULL,
  `account` VARCHAR(64) NOT NULL,
  `debit_minor` INT NOT NULL,
  `credit_minor` INT NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_gift_card_ledger_scope ON `gift_card_ledger` (`store_id`);
CREATE INDEX idx_gift_card_ledger_scope_created ON `gift_card_ledger` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_gift_card_ledger_scope_handle ON `gift_card_ledger` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `gift_card_ledger_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_gift_card_ledger_tl ON `gift_card_ledger_timeline` (`store_id`, `owner_id`, `created_at`);
ALTER TABLE `locations` ADD COLUMN `pickup_enabled` TINYINT(1) NULL;
ALTER TABLE `locations` ADD COLUMN `pickup_time` VARCHAR(255) NULL;
CREATE TABLE IF NOT EXISTS `orders` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `reference` VARCHAR(255) NULL,
  `email` VARCHAR(255) NULL,
  `currency` VARCHAR(255) NULL,
  `subtotal_amount_minor` BIGINT NULL,
  `subtotal_currency` CHAR(3) NULL,
  `discount_total_amount_minor` BIGINT NULL,
  `discount_total_currency` CHAR(3) NULL,
  `discount_code` VARCHAR(255) NULL,
  `shipping_total_amount_minor` BIGINT NULL,
  `shipping_total_currency` CHAR(3) NULL,
  `tax_total_amount_minor` BIGINT NULL,
  `tax_total_currency` CHAR(3) NULL,
  `total_amount_minor` BIGINT NULL,
  `total_currency` CHAR(3) NULL,
  `shipping_address` JSON NULL,
  `shipping_name` VARCHAR(255) NULL,
  `tax_source` VARCHAR(255) NULL,
  `payment_status` VARCHAR(64) NULL,
  `fulfilment_status` VARCHAR(64) NULL,
  `placed_at` DATETIME(3) NULL,
  `customer_id` VARCHAR(64) NULL,
  `shipping_code` VARCHAR(255) NULL,
  `gift_card_total_amount_minor` BIGINT NULL,
  `gift_card_total_currency` CHAR(3) NULL,
  `gift_card_last_four` VARCHAR(255) NULL,
  `payment_session_id` VARCHAR(255) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_orders_scope ON `orders` (`store_id`);
CREATE INDEX idx_orders_scope_created ON `orders` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_orders_scope_handle ON `orders` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `orders_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_orders_mf ON `orders_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `orders_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_orders_tag ON `orders_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `orders_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_orders_tl ON `orders_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `orders_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_orders_sv ON `orders_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `order_lines` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `order_id` VARCHAR(64) NULL,
  `product_id` VARCHAR(64) NULL,
  `variant_id` VARCHAR(64) NULL,
  `title` VARCHAR(255) NOT NULL,
  `sku` VARCHAR(255) NULL,
  `quantity` INT NULL,
  `unit_price_amount_minor` BIGINT NULL,
  `unit_price_currency` CHAR(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_order_lines_scope ON `order_lines` (`store_id`);
CREATE INDEX idx_order_lines_scope_created ON `order_lines` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_order_lines_scope_handle ON `order_lines` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `order_lines_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_order_lines_mf ON `order_lines_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `order_lines_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_order_lines_tag ON `order_lines_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `order_lines_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_order_lines_tl ON `order_lines_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `order_lines_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_order_lines_sv ON `order_lines_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `payment_providers` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `app_id` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `method_kinds` JSON NULL,
  `currencies` JSON NULL,
  `countries` JSON NULL,
  `session_url` VARCHAR(255) NOT NULL,
  `secret` VARCHAR(255) NOT NULL,
  `test_mode` TINYINT(1) NULL,
  `active` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_payment_providers_scope ON `payment_providers` (`store_id`);
CREATE INDEX idx_payment_providers_scope_created ON `payment_providers` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_payment_providers_scope_handle ON `payment_providers` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `payment_providers_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_payment_providers_mf ON `payment_providers_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `payment_providers_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_payment_providers_tag ON `payment_providers_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `payment_providers_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_payment_providers_tl ON `payment_providers_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `payment_providers_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_payment_providers_sv ON `payment_providers_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `offline_payment_methods` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `name` VARCHAR(255) NOT NULL,
  `instructions` MEDIUMTEXT NOT NULL,
  `requires_approval` TINYINT(1) NULL,
  `active` TINYINT(1) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_offline_payment_methods_scope ON `offline_payment_methods` (`store_id`);
CREATE INDEX idx_offline_payment_methods_scope_created ON `offline_payment_methods` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_offline_payment_methods_scope_handle ON `offline_payment_methods` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `offline_payment_methods_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_offline_payment_methods_mf ON `offline_payment_methods_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `offline_payment_methods_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_offline_payment_methods_tag ON `offline_payment_methods_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `offline_payment_methods_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_offline_payment_methods_tl ON `offline_payment_methods_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `offline_payment_methods_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_offline_payment_methods_sv ON `offline_payment_methods_saved_views` (`store_id`, `position`);
CREATE TABLE IF NOT EXISTS `payment_sessions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `provider_id` VARCHAR(64) NULL,
  `kind` VARCHAR(64) NULL,
  `status` VARCHAR(64) NULL,
  `amount_amount_minor` BIGINT NULL,
  `amount_currency` CHAR(3) NULL,
  `request_id` VARCHAR(255) NULL,
  `provider_reference` VARCHAR(255) NULL,
  `rejection_reason` VARCHAR(255) NULL,
  `provider_message` MEDIUMTEXT NULL,
  `redirect_url` VARCHAR(255) NULL,
  `resolved_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_payment_sessions_scope ON `payment_sessions` (`store_id`);
CREATE INDEX idx_payment_sessions_scope_created ON `payment_sessions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_payment_sessions_scope_handle ON `payment_sessions` (`store_id`, `handle`);
CREATE TABLE IF NOT EXISTS `payment_sessions_metafields` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `definition_id` VARCHAR(64) NULL,
  `namespace` VARCHAR(255) NOT NULL,
  `metafield_key` VARCHAR(255) NOT NULL,
  `value_type` VARCHAR(255) NOT NULL,
  `value` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_payment_sessions_mf ON `payment_sessions_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE TABLE IF NOT EXISTS `payment_sessions_tags` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `tag` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_payment_sessions_tag ON `payment_sessions_tags` (`store_id`, `owner_id`, `tag`);
CREATE TABLE IF NOT EXISTS `payment_sessions_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_payment_sessions_tl ON `payment_sessions_timeline` (`store_id`, `owner_id`, `created_at`);
CREATE TABLE IF NOT EXISTS `payment_sessions_saved_views` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `name` VARCHAR(255) NOT NULL,
  `query` MEDIUMTEXT NULL,
  `sort` VARCHAR(255) NULL,
  `columns` JSON NULL,
  `shared` TINYINT(1) NOT NULL DEFAULT 0,
  `position` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_payment_sessions_sv ON `payment_sessions_saved_views` (`store_id`, `position`);
