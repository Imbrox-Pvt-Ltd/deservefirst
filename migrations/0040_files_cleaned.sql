-- 0040 · files cleaned
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: qa3-content. Whether what a camera writes beside a picture was taken
-- out of the stored file. Empty for every file there is now, which is what
-- makes the job look at them.

ALTER TABLE `files` ADD COLUMN `cleaned` INT NULL;
