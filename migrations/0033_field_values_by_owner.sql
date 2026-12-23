-- 0033 · field values by owner
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Whether a record has a value in some range is answered from the index alone.
-- With the owner by itself, each question read every value the record has.

CREATE INDEX idx_content_field_values_owner_values ON `content_field_values` (`store_id`, `owner_id`, `field_key`, `number_value`, `date_value`);
ALTER TABLE `content_field_values` DROP INDEX `idx_content_field_values_owner`;
