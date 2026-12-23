-- 0002 · release-api module release states
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Expand and migrate. `enabled` stays: older code and the terminal kill switch
-- still read and write it. Nobody's access changes — on becomes public, off
-- stays off, and a module with no row keeps having none, which means public.

ALTER TABLE `platform_module_states` ADD COLUMN `release_state` VARCHAR(64) NULL;
UPDATE `platform_module_states`
  SET `release_state` = CASE WHEN `enabled` = 1 THEN 'public' ELSE 'off' END
  WHERE `release_state` IS NULL;
CREATE TABLE IF NOT EXISTS `platform_module_stores` (
  `id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `module_id` VARCHAR(255) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE UNIQUE INDEX uq_platform_module_stores_handle ON `platform_module_stores` (`handle`);
