-- 0051 · what the developer dashboard says about an app and a client's store
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: ui-platform. When an app's secret was made, whether its way to
-- merchants was chosen, and who made and released a version.
--
-- `confirmed_at` is what makes a store's approval of a partner open anything.
-- It is deliberately left empty for every approval there is: those were given
-- without a limit, so the store has to give them again.

ALTER TABLE `apps` ADD COLUMN `client_secret_at` DATETIME(3) NULL;
ALTER TABLE `apps` ADD COLUMN `distribution_chosen_at` DATETIME(3) NULL;
UPDATE `apps` SET `client_secret_at` = `created_at` WHERE `client_secret_at` IS NULL;
UPDATE `apps` SET `distribution_chosen_at` = `created_at` WHERE `distribution_chosen_at` IS NULL AND (`status` <> 'draft' OR `distribution` = 'custom');

ALTER TABLE `app_versions` ADD COLUMN `app_name` VARCHAR(255) NULL;
ALTER TABLE `app_versions` ADD COLUMN `created_by` VARCHAR(64) NULL;
ALTER TABLE `app_versions` ADD COLUMN `released_by` VARCHAR(64) NULL;

ALTER TABLE `partner_store_links` ADD COLUMN `confirmed_at` DATETIME(3) NULL;
ALTER TABLE `partner_store_links` ADD COLUMN `confirmed_by` VARCHAR(64) NULL;
