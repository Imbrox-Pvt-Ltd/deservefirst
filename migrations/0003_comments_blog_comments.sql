-- 0003 · comments blog comments
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Lane: comments. Blog comments and their audit trail; additive only. The
-- comment policy is `blogs.comment_policy`, which already exists.

CREATE TABLE IF NOT EXISTS `blog_comments` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `post_id` VARCHAR(64) NOT NULL,
  `blog_id` VARCHAR(64) NOT NULL,
  `author_name` VARCHAR(255) NOT NULL,
  `author_email` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(64) NOT NULL,
  `ip_hash` VARCHAR(255) NULL,
  `user_agent` VARCHAR(255) NULL,
  `published_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blog_comments_scope ON `blog_comments` (`store_id`);
CREATE INDEX idx_blog_comments_scope_created ON `blog_comments` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_blog_comments_scope_handle ON `blog_comments` (`store_id`, `handle`);
CREATE INDEX idx_blog_comments_post ON `blog_comments` (`store_id`, `post_id`, `status`, `created_at`);
CREATE INDEX idx_blog_comments_blog ON `blog_comments` (`store_id`, `blog_id`, `status`);
CREATE TABLE IF NOT EXISTS `blog_comments_timeline` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `owner_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(255) NOT NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_label` VARCHAR(255) NOT NULL,
  `message` MEDIUMTEXT NOT NULL,
  `changes` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blog_comments_tl ON `blog_comments_timeline` (`store_id`, `owner_id`, `created_at`);
