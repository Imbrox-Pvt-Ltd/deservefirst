-- 0009 · comments spam check
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: comments. What the automatic check found on each comment, and the two
-- lookups it makes. Additive only; needs `blog_comments` (0008).

ALTER TABLE `blog_comments` ADD COLUMN `spam_score` INT NULL;
ALTER TABLE `blog_comments` ADD COLUMN `spam_reasons` JSON NULL;
ALTER TABLE `blog_comments` ADD COLUMN `body_hash` VARCHAR(255) NULL;
CREATE INDEX idx_blog_comments_text ON `blog_comments` (`store_id`, `body_hash`, `created_at`);
CREATE INDEX idx_blog_comments_sender ON `blog_comments` (`store_id`, `ip_hash`, `created_at`);
