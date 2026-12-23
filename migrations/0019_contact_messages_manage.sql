-- 0019 · contact-messages manage
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: contact-messages. Deleting a message, removing a subscriber and
-- exporting subscribers need `store.messages.manage`. Whoever could read
-- messages could do all three before. A role that runs the store or the
-- organisation keeps them; every other role that reads messages only reads.

UPDATE `roles`
   SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'store.messages.manage')
 WHERE JSON_CONTAINS(`permissions`, '"store.messages.read"')
   AND NOT JSON_CONTAINS(`permissions`, '"store.messages.manage"')
   AND (JSON_CONTAINS(`permissions`, '"store.staff.manage"') OR JSON_CONTAINS(`permissions`, '"organization.users.manage"'));
