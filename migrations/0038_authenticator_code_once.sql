-- 0038 · an authenticator code opens one session
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: fix-two-step. The time step of the last authenticator code a person
-- used. A code is accepted only when its step is later. Empty means none yet,
-- so everybody who has two-step on goes on signing in as before.

ALTER TABLE `users` ADD COLUMN `mfa_last_step` INT NULL;
