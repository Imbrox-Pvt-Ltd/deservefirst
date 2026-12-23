-- Minimal MariaDB/MySQL schema for the dialect check.
--
-- Same tables and columns as schema.sql (Postgres). Types are loose for the
-- same reason: the question is whether the adapter's SQL parses and runs, not
-- whether this is the platform schema. Identifiers are quoted because `match`
-- is reserved on MySQL and unquoted CREATE would fail for a reason that is
-- not the statement under test.
DROP TABLE IF EXISTS `collections`;
DROP TABLE IF EXISTS `checkouts`;
DROP TABLE IF EXISTS `stores`;
DROP TABLE IF EXISTS `pages_timeline`;
DROP TABLE IF EXISTS `platform_module_states`;
DROP TABLE IF EXISTS `store_settings`;
DROP TABLE IF EXISTS `webhook_deliveries`;
DROP TABLE IF EXISTS `webhook_subscriptions`;
DROP TABLE IF EXISTS `files`;
DROP TABLE IF EXISTS `catalogs`;
DROP TABLE IF EXISTS `offline_shipping_rates`;
DROP TABLE IF EXISTS `order_lines`;
DROP TABLE IF EXISTS `product_variants`;
DROP TABLE IF EXISTS `products`;
DROP TABLE IF EXISTS `gift_cards`;
DROP TABLE IF EXISTS `function_deployments`;
DROP TABLE IF EXISTS `pages_seo`;
DROP TABLE IF EXISTS `app_installations`;
DROP TABLE IF EXISTS `apps`;
DROP TABLE IF EXISTS `app_request_logs`;

CREATE TABLE `app_request_logs` (
  `id` VARCHAR(64) PRIMARY KEY, `app_id` TEXT, `store_id` TEXT, `type` TEXT, `method` TEXT,
  `path` TEXT, `status` INT, `duration_ms` INT, `api_version` TEXT, `deprecation` TEXT,
  `at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `apps` (
  `id` VARCHAR(64) PRIMARY KEY, `partner_id` TEXT, `name` TEXT, `handle` TEXT, `status` TEXT,
  `distribution` TEXT, `app_url` TEXT, `redirect_uris` TEXT, `requested_scopes` TEXT,
  `client_id` TEXT, `client_secret_hash` TEXT, `webhook_url` TEXT, `webhook_secret` TEXT,
  `suspended_reason` TEXT, `version` INT DEFAULT 1, `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `app_installations` (
  `id` VARCHAR(64) PRIMARY KEY, `app_id` TEXT, `store_id` TEXT, `status` TEXT, `granted_scopes` TEXT,
  `version_id` TEXT, `installed_at` DATETIME(3), `uninstalled_at` DATETIME(3), `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `pages_seo` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` VARCHAR(64), `owner_id` VARCHAR(64), `title` TEXT,
  `description` TEXT, `canonical_url` TEXT, `og_image_url` TEXT, `no_index` INT, `no_follow` INT,
  UNIQUE KEY `pages_seo_owner` (`store_id`, `owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `function_deployments` (
  `id` VARCHAR(64) PRIMARY KEY, `handle` TEXT, `app_id` TEXT, `point` TEXT, `name` TEXT,
  `wasm_base64` TEXT, `timeout_ms` INT, `memory_pages` INT, `status` TEXT,
  `disabled_reason` TEXT, `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `gift_cards` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `last_four` TEXT, `code_hash` TEXT,
  `initial_balance_minor` BIGINT, `balance_minor` BIGINT, `currency` TEXT, `status` TEXT,
  `expires_at` DATETIME(3), `customer_id` TEXT, `note` TEXT, `published_channels` TEXT,
  `version` INT DEFAULT 1,
  `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3), `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `products` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `title` TEXT, `description` TEXT,
  `status` TEXT, `vendor` TEXT, `product_type` TEXT,
  `price_amount_minor` BIGINT, `price_currency` TEXT,
  `compare_at_price_amount_minor` BIGINT, `compare_at_price_currency` TEXT,
  `cost_per_item_amount_minor` BIGINT, `cost_per_item_currency` TEXT,
  `published_channels` TEXT, `option_names` TEXT, `version` INT DEFAULT 1,
  `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3), `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `product_variants` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `product_id` TEXT, `sku` TEXT,
  `option_values` TEXT, `price_amount_minor` BIGINT, `price_currency` TEXT,
  `inventory_quantity` INT, `position` INT, `version` INT DEFAULT 1, `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `order_lines` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `created_at` DATETIME(3),
  `updated_at` DATETIME(3), `version` INT, `order_id` TEXT, `product_id` TEXT, `variant_id` TEXT,
  `title` TEXT, `sku` TEXT, `quantity` INT, `unit_price_amount_minor` BIGINT,
  `unit_price_currency` TEXT, `published_channels` TEXT, `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `offline_shipping_rates` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `created_at` DATETIME(3),
  `updated_at` DATETIME(3), `version` INT, `code` TEXT, `name` TEXT, `description` TEXT,
  `basis` TEXT, `price_amount_minor` BIGINT, `price_currency` TEXT, `countries` TEXT,
  `min_value` INT, `max_value` INT, `active` INT, `published_channels` TEXT, `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `catalogs` (
  `id` VARCHAR(64) PRIMARY KEY, `organization_id` TEXT, `handle` TEXT, `created_at` DATETIME(3),
  `updated_at` DATETIME(3), `version` INT, `name` TEXT, `description` TEXT, `status` TEXT,
  `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `files` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `created_at` DATETIME(3),
  `updated_at` DATETIME(3), `version` INT, `name` TEXT, `alt` TEXT, `mime_type` TEXT,
  `size_bytes` BIGINT, `storage_key` TEXT, `width` INT, `height` INT, `status` TEXT,
  `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `webhook_subscriptions` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `app_id` TEXT, `event_type` TEXT,
  `url` TEXT, `secret` TEXT, `status` TEXT, `consecutive_failures` INT, `disabled_reason` TEXT,
  `version` INT DEFAULT 1, `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3),
  `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `webhook_deliveries` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `subscription_id` TEXT, `event_id` TEXT,
  `event_type` TEXT, `payload` TEXT, `status` TEXT, `attempts` INT, `response_status` INT,
  `error` TEXT, `next_attempt_at` DATETIME(3), `delivered_at` DATETIME(3),
  `version` INT DEFAULT 1, `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `store_settings` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `setting_key` TEXT, `value` TEXT,
  `version` INT DEFAULT 1, `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `platform_module_states` (
  `id` VARCHAR(64) PRIMARY KEY, `handle` TEXT, `module_id` TEXT, `enabled` INT, `reason` TEXT,
  `version` INT DEFAULT 1, `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `pages_timeline` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `owner_id` TEXT, `kind` TEXT, `actor_id` TEXT,
  `actor_label` TEXT, `message` TEXT, `changes` TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `stores` (
  `id` VARCHAR(64) PRIMARY KEY, `handle` TEXT, `base_currency` TEXT, `status` TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `checkouts` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `token` TEXT,
  `status` TEXT, `currency` TEXT, `email` TEXT,
  `shipping_address` TEXT, `chosen_rate` TEXT, `payment_provider_id` TEXT,
  `tax_determined` TINYINT, `tax_amount_minor` BIGINT, `tax_currency` TEXT, `tax_source` TEXT,
  `discount_code` TEXT, `discount_total_amount_minor` BIGINT, `discount_total_currency` TEXT,
  `gift_card_id` TEXT, `gift_card_last_four` TEXT,
  `gift_card_total_amount_minor` BIGINT, `gift_card_total_currency` TEXT,
  `order_id` TEXT, `version` INT DEFAULT 1,
  `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3), `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `collections` (
  `id` VARCHAR(64) PRIMARY KEY, `store_id` TEXT, `handle` TEXT, `title` TEXT,
  `type` TEXT, `match` TEXT, `conditions` TEXT, `exclusions` TEXT, `product_ids` TEXT,
  `published_channels` TEXT, `sort_order` TEXT, `version` INT DEFAULT 1,
  `created_at` DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3), `deleted_at` DATETIME(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
