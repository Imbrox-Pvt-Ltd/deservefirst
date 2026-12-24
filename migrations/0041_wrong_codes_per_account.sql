-- 0041 · wrong two-step codes count per account
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-code-guesses. How many wrong authenticator codes a person's account
-- was sent, over all sign-ins, and when the last one came. Empty for everybody,
-- so nobody waits after the upgrade.

ALTER TABLE `users` ADD COLUMN `mfa_wrong_codes` INT NULL;
ALTER TABLE `users` ADD COLUMN `mfa_wrong_at` DATETIME(3) NULL;
