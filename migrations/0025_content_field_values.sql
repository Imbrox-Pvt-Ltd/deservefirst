-- 0025 · field value index
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. What records hold in fields a list may be filtered
-- or sorted by, one row a value. Empty until a field is made filterable, so there
-- is nothing to fill in: no field is, before this.

CREATE TABLE IF NOT EXISTS `content_field_values` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `owner_kind` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `field_key` VARCHAR(255) NOT NULL,
  `position` INT NOT NULL,
  `text_value` VARCHAR(255) NULL,
  `number_value` DECIMAL(40,20) NULL,
  `date_value` DATETIME(3) NULL,
  `unique_value` VARCHAR(255) NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_content_field_values_text ON `content_field_values` (`store_id`, `field_key`, `text_value`, `owner_id`);
CREATE INDEX idx_content_field_values_number ON `content_field_values` (`store_id`, `field_key`, `number_value`, `owner_id`);
CREATE INDEX idx_content_field_values_date ON `content_field_values` (`store_id`, `field_key`, `date_value`, `owner_id`);
CREATE INDEX idx_content_field_values_owner ON `content_field_values` (`store_id`, `owner_id`);
CREATE UNIQUE INDEX uq_content_field_values_once ON `content_field_values` (`store_id`, `field_key`, `unique_value`);
