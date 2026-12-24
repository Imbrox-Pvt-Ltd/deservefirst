-- 0042 · what a partner organization says about itself
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: ui-platform. The focus, address and contact asked for when a partner
-- organization is made, and when its maker agreed. Empty for every one there is
-- now, and nothing asks them to fill it in.

ALTER TABLE `partners` ADD COLUMN `focus` VARCHAR(64) NULL;
ALTER TABLE `partners` ADD COLUMN `country_code` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `region` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `job_title` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `contact_email` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `phone` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `address1` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `address2` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `city` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `postal_code` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `linkedin_url` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `facebook_url` VARCHAR(255) NULL;
ALTER TABLE `partners` ADD COLUMN `agreed_at` DATETIME(3) NULL;
