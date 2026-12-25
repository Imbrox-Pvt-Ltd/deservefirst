-- 0053 · pixels of partners
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: round3-access. Which partners added or changed a custom pixel, so that a
-- store that ends a partner's access is told what code of theirs is left. Empty
-- for the pixels there are: who wrote those is not known.

ALTER TABLE `storefront_pixels` ADD COLUMN `partner_ids` JSON NULL;
