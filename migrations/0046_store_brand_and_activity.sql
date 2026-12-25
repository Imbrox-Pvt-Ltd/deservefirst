-- 0046 · store_brand_and_activity
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- A store's brand, the values of its own fields on the shop itself, and the
-- indexes its activity log is read along: every record's history, newest first.

ALTER TABLE `stores` ADD COLUMN `brand` JSON NULL;
CREATE TABLE IF NOT EXISTS `stores_metafields` (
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
CREATE UNIQUE INDEX uq_stores_mf ON `stores_metafields` (`store_id`, `owner_id`, `namespace`, `metafield_key`);
CREATE INDEX idx_stores_tl_at ON `stores_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_pages_tl_at ON `pages_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_blog_posts_tl_at ON `blog_posts_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_blog_comments_tl_at ON `blog_comments_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_policies_tl_at ON `policies_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_metaobject_definitions_tl_at ON `metaobject_definitions_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_metafield_definitions_tl_at ON `metafield_definitions_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_products_tl_at ON `products_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_collections_tl_at ON `collections_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_customers_tl_at ON `customers_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_companies_tl_at ON `companies_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_locations_tl_at ON `locations_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_purchase_orders_tl_at ON `purchase_orders_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_transfers_tl_at ON `transfers_timeline` (`store_id`, `created_at`, `id`);
CREATE INDEX idx_requests_tl_at ON `requests_timeline` (`store_id`, `created_at`, `id`);
