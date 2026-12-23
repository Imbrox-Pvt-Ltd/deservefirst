-- 0014 · fix-staff invited stores
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-staff. Which link opened a seat, so one invitation can open several
-- stores and a link opens nothing else. Nobody is given a store here: people
-- who accepted an invitation that named none keep none, and Settings, Users
-- shows them to the owner with "Give access".

ALTER TABLE `memberships` ADD COLUMN `invitation_id` VARCHAR(255) NULL;
CREATE INDEX idx_memberships_invitation_id ON `memberships` (`invitation_id`);
