-- 0013 · fix-staff author names
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-staff. A person with no name was credited by sign-in address, and
-- the address was published on their posts. Each becomes the person's name, or
-- nothing, which the storefront prints as the store's name. Rendered pages are
-- kept in the API's memory for a minute and go when it restarts.

UPDATE `blog_posts` SET
  `author` = (
    SELECT NULLIF(TRIM(CONCAT(COALESCE(u.`first_name`, ''), ' ', COALESCE(u.`last_name`, ''))), '')
      FROM `users` u
     WHERE u.`id` = `blog_posts`.`author_user_id` AND CONCAT(COALESCE(u.`first_name`, ''), COALESCE(u.`last_name`, '')) NOT LIKE '%_@_%._%'
  ),
  `updated_at` = CURRENT_TIMESTAMP(3),
  `version` = `version` + 1
 WHERE `author` LIKE '%_@_%._%';
UPDATE `blog_post_revisions` SET `author_name` = NULL WHERE `author_name` LIKE '%_@_%._%';
UPDATE `page_revisions` SET `author_name` = NULL WHERE `author_name` LIKE '%_@_%._%';
