-- 0018 · contact-messages subscribers
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: contact-messages. A theme's email sign-up was stored as a contact
-- message. Each one is recognised by the words the first-party theme sent with
-- it, and becomes a subscriber. No table changes and no row is removed.
--
-- One address is one subscriber: the first sign-up is kept in view, and later
-- ones are hidden beside it. Removing the subscriber deletes them all.

UPDATE `contact_messages`
   SET `status` = 'subscribed', `email` = LOWER(`email`)
 WHERE `body` IN ('Newsletter sign-up', 'Inscription à la newsletter', 'Joined the contact list', 'A rejoint la liste de contacts')
   AND (`name` IS NULL OR `name` = '');

UPDATE `contact_messages` AS later
  JOIN `contact_messages` AS earlier
    ON earlier.`store_id` = later.`store_id` AND earlier.`email` = later.`email` AND earlier.`status` = 'subscribed'
   AND earlier.`deleted_at` IS NULL
   AND (earlier.`created_at` < later.`created_at` OR (earlier.`created_at` = later.`created_at` AND earlier.`id` < later.`id`))
   SET later.`deleted_at` = CURRENT_TIMESTAMP(3)
 WHERE later.`status` = 'subscribed' AND later.`deleted_at` IS NULL;
