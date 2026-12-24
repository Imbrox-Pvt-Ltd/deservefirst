-- 0036 · entries without an address
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: types-editor-theme. An entry is addressed by its handle, which was made
-- from its name. A name in a script without Latin letters or digits left the
-- first such entry with an empty handle and the next ones with `-2`, `-3`:
-- none of them could be opened or named by a theme. New entries take their
-- type's name instead, and these get the same with their own id behind it,
-- which nobody else can hold. The merchant may choose a better one.

UPDATE `metaobject_entries` e
  JOIN `metaobject_definitions` d ON d.`store_id` = e.`store_id` AND d.`id` = e.`definition_id`
   SET e.`handle` = CONCAT(LEFT(REPLACE(LOWER(d.`type`), '_', '-'), 128), '-', LOWER(e.`id`))
 WHERE e.`handle` IS NULL OR e.`handle` = '' OR e.`handle` REGEXP '^-[0-9]+$';
