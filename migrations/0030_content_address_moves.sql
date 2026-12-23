-- 0030 · content address moves
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- A content type whose pages moved, and how many of its entries have their
-- redirect. No type has been renamed with pages before this, so it starts empty.

CREATE TABLE IF NOT EXISTS `content_address_moves` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `definition_id` VARCHAR(64) NOT NULL,
  `from_address` VARCHAR(255) NOT NULL,
  `to_address` VARCHAR(255) NOT NULL,
  `last_entry_id` VARCHAR(64) NULL,
  `done_rows` INT NULL,
  `finished_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_content_address_moves_open ON `content_address_moves` (`store_id`, `finished_at`, `created_at`);
