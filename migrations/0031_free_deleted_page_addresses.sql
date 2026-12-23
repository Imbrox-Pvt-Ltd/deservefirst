-- 0031 · free deleted page addresses
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-qa2-storefront. Deleting a page now gives its address back, as it
-- does for posts and blogs. This does it for pages that were already deleted.

UPDATE `pages`
   SET `handle` = CONCAT('deleted--', `id`)
 WHERE `deleted_at` IS NOT NULL
   AND `handle` <> CONCAT('deleted--', `id`);
