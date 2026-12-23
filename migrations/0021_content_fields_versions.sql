-- 0021 · content-fields versions
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: content-fields. A saved version of a page or a post also keeps what the
-- store's own fields held. Additive only: older versions have none, and
-- restoring one of them leaves the fields as they are.

ALTER TABLE `page_revisions` ADD COLUMN `custom_fields` JSON NULL;
ALTER TABLE `blog_post_revisions` ADD COLUMN `custom_fields` JSON NULL;
