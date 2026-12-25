-- 0054 · a session an organization has ended while it was somewhere else
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: round3-security-fixes. A session is in one store at a time. "Log out of
-- all devices" ended those in the organization's own stores and missed one that
-- was in another company's at that moment. It goes on there, and says here which
-- organizations it opens nothing of any more. Empty for every session there is.

ALTER TABLE `sessions` ADD COLUMN `signed_out_of` JSON NULL;
