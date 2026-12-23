-- Minimal Postgres schema for the dialect check.
--
-- NOT the platform's schema: only the columns the checked statements touch,
-- because the question here is "does this SQL parse and run on Postgres", not
-- "is the schema identical". Types are deliberately loose for the same reason —
-- a column that is TEXT here and VARCHAR(64) in MySQL still proves the
-- statement's SYNTAX and its placeholder style are right, which is the class of
-- bug this exists for (B33-001, B33-004, B34-001).
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

CREATE TABLE app_request_logs (
  id TEXT PRIMARY KEY, app_id TEXT, store_id TEXT, type TEXT, method TEXT,
  path TEXT, status INT, duration_ms INT, api_version TEXT, deprecation TEXT, at TIMESTAMPTZ
);

CREATE TABLE apps (
  id TEXT PRIMARY KEY, partner_id TEXT, name TEXT, handle TEXT, status TEXT,
  distribution TEXT, app_url TEXT, redirect_uris TEXT, requested_scopes TEXT,
  client_id TEXT, client_secret_hash TEXT, webhook_url TEXT, webhook_secret TEXT,
  suspended_reason TEXT, version INT DEFAULT 1, created_at TIMESTAMPTZ DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE app_installations (
  id TEXT PRIMARY KEY, app_id TEXT, store_id TEXT, status TEXT, granted_scopes TEXT,
  version_id TEXT, installed_at TIMESTAMPTZ, uninstalled_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ
);

CREATE TABLE pages_seo (
  id TEXT PRIMARY KEY, store_id TEXT, owner_id TEXT, title TEXT, description TEXT,
  canonical_url TEXT, og_image_url TEXT, no_index INT, no_follow INT,
  CONSTRAINT pages_seo_owner UNIQUE (store_id, owner_id)
);

CREATE TABLE function_deployments (
  id TEXT PRIMARY KEY, handle TEXT, app_id TEXT, point TEXT, name TEXT,
  wasm_base64 TEXT, timeout_ms INT, memory_pages INT, status TEXT,
  disabled_reason TEXT, created_at TIMESTAMPTZ DEFAULT now(), deleted_at TIMESTAMPTZ
);

CREATE TABLE gift_cards (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, last_four TEXT, code_hash TEXT,
  initial_balance_minor BIGINT, balance_minor BIGINT, currency TEXT, status TEXT,
  expires_at TIMESTAMPTZ, customer_id TEXT, note TEXT, published_channels TEXT,
  version INT DEFAULT 1,
  -- Batch 36: the deduct and refund writes stamp `updated_at`, so the check
  -- schema needs it. It was absent, and the statements had never been run here.
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ
);

CREATE TABLE products (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, title TEXT, description TEXT,
  status TEXT, vendor TEXT, product_type TEXT,
  price_amount_minor BIGINT, price_currency TEXT,
  compare_at_price_amount_minor BIGINT, compare_at_price_currency TEXT,
  cost_per_item_amount_minor BIGINT, cost_per_item_currency TEXT,
  published_channels TEXT, option_names TEXT, version INT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ
);

CREATE TABLE product_variants (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, product_id TEXT, sku TEXT,
  option_values TEXT, price_amount_minor BIGINT, price_currency TEXT,
  inventory_quantity INT, position INT, version INT DEFAULT 1, deleted_at TIMESTAMPTZ
);

CREATE TABLE order_lines (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ, version INT, order_id TEXT, product_id TEXT, variant_id TEXT,
  title TEXT, sku TEXT, quantity INT, unit_price_amount_minor BIGINT,
  unit_price_currency TEXT, published_channels TEXT, deleted_at TIMESTAMPTZ
);

CREATE TABLE offline_shipping_rates (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ, version INT, code TEXT, name TEXT, description TEXT,
  basis TEXT, price_amount_minor BIGINT, price_currency TEXT, countries TEXT,
  min_value INT, max_value INT, active INT, published_channels TEXT, deleted_at TIMESTAMPTZ
);

CREATE TABLE catalogs (
  id TEXT PRIMARY KEY, organization_id TEXT, handle TEXT, created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ, version INT, name TEXT, description TEXT, status TEXT,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE files (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ, version INT, name TEXT, alt TEXT, mime_type TEXT,
  size_bytes BIGINT, storage_key TEXT, width INT, height INT, status TEXT,
  deleted_at TIMESTAMPTZ
);

-- Batch 35: the core tables, for the statements that island produced.
CREATE TABLE webhook_subscriptions (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, app_id TEXT, event_type TEXT,
  url TEXT, secret TEXT, status TEXT, consecutive_failures INT, disabled_reason TEXT,
  version INT DEFAULT 1, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE webhook_deliveries (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, subscription_id TEXT, event_id TEXT,
  event_type TEXT, payload TEXT, status TEXT, attempts INT, response_status INT,
  error TEXT, next_attempt_at TIMESTAMPTZ, delivered_at TIMESTAMPTZ,
  version INT DEFAULT 1, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ
);

CREATE TABLE store_settings (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, setting_key TEXT, value TEXT,
  version INT DEFAULT 1, deleted_at TIMESTAMPTZ
);

CREATE TABLE platform_module_states (
  id TEXT PRIMARY KEY, handle TEXT, module_id TEXT, enabled INT, reason TEXT,
  version INT DEFAULT 1, deleted_at TIMESTAMPTZ
);

CREATE TABLE pages_timeline (
  id TEXT PRIMARY KEY, store_id TEXT, owner_id TEXT, kind TEXT, actor_id TEXT,
  actor_label TEXT, message TEXT, changes TEXT
);

CREATE TABLE stores (
  id TEXT PRIMARY KEY, handle TEXT, base_currency TEXT, status TEXT
);

-- Batch 36: the checkout, for the gift-card write.
-- Only the columns the checked statements touch. A full mirror of the real
-- schema would be a second schema to keep in step, and the point here is to run
-- the ADAPTER's SQL against a real parser, not to reproduce db:sync.
CREATE TABLE checkouts (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, token TEXT,
  status TEXT, currency TEXT, email TEXT,
  shipping_address TEXT, chosen_rate TEXT, payment_provider_id TEXT,
  tax_determined BOOLEAN, tax_amount_minor BIGINT, tax_currency TEXT, tax_source TEXT,
  discount_code TEXT, discount_total_amount_minor BIGINT, discount_total_currency TEXT,
  gift_card_id TEXT, gift_card_last_four TEXT,
  gift_card_total_amount_minor BIGINT, gift_card_total_currency TEXT,
  order_id TEXT, version INT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ
);

-- Batch 37: collections, for the faceted listing that B36-007 emptied.
-- `products` already carries product_type and vendor above.
CREATE TABLE collections (
  id TEXT PRIMARY KEY, store_id TEXT, handle TEXT, title TEXT,
  type TEXT, match TEXT, conditions TEXT, exclusions TEXT, product_ids TEXT,
  published_channels TEXT, sort_order TEXT, version INT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ
);
