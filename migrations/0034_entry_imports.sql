-- 0034 · entry imports
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- How far an import is, so that one interrupted goes on from there. Which
-- column is which field is read from the file's first row, so no map is kept.

ALTER TABLE `content_imports` ADD COLUMN `details` JSON NULL;
ALTER TABLE `content_imports` ADD COLUMN `last_row` INT NULL;
ALTER TABLE `content_imports` DROP COLUMN `column_map`;
