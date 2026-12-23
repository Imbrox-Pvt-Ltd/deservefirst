-- 0024 · field order and use
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-foundation. Where a field stands on a form, whether lists may
-- be narrowed by it, and whether its values must differ. Additive only: a field
-- from before has none of these and behaves as it did.

ALTER TABLE `metafield_definitions` ADD COLUMN `position` INT NULL;
ALTER TABLE `metafield_definitions` ADD COLUMN `filterable` TINYINT(1) NULL;
ALTER TABLE `metafield_definitions` ADD COLUMN `unique_values` TINYINT(1) NULL;
