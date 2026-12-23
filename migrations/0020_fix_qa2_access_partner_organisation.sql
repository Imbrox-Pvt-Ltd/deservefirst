-- 0020 · fix-qa2-access partner organisation
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-qa2-access. The organisation that owns the stores a partner builds,
-- made with the first of them. Nothing is moved here: stores that partners
-- built earlier stay where they are, and
-- tools/security/stores-in-another-organisation.sql lists the ones to ask about.

ALTER TABLE `partners` ADD COLUMN `organization_id` VARCHAR(64) NULL;
