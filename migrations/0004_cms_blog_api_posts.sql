-- 0004 · cms_blog_api_posts
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Destructive changes (DROP, MODIFY, RENAME) belong here, written deliberately,
-- and follow expand → migrate → contract (§17.2): add the new shape, move the
-- data while both exist, and remove the old one in a LATER migration once
-- nothing reads it.

-- Blog posts and blogs: the columns the admin's editor writes, and the saved
-- versions of a post. Additive only.
--
-- `announced_at` is filled for posts readers can already see, so the scheduler
-- does not announce a store's whole archive on its first run. A post still
-- waiting for its date keeps NULL, which is what makes it announce itself.

-- The baseline was written before blogs existed, so a database built only from
-- these files has neither table. Both are created in their earlier shape when
-- absent; on every other database these two statements do nothing.
CREATE TABLE IF NOT EXISTS `blogs` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `title` VARCHAR(255) NOT NULL,
  `comment_policy` VARCHAR(64) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY idx_blogs_scope (`store_id`),
  KEY idx_blogs_scope_created (`store_id`, `created_at`, `id`),
  UNIQUE KEY uq_blogs_scope_handle (`store_id`, `handle`)
);
CREATE TABLE IF NOT EXISTS `blog_posts` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `blog_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NULL,
  `excerpt` MEDIUMTEXT NULL,
  `author` VARCHAR(255) NULL,
  `status` VARCHAR(64) NULL,
  `published_at` DATETIME(3) NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`),
  KEY idx_blog_posts_scope (`store_id`),
  KEY idx_blog_posts_scope_created (`store_id`, `created_at`, `id`),
  UNIQUE KEY uq_blog_posts_scope_handle (`store_id`, `handle`)
);

ALTER TABLE `blogs` ADD COLUMN `template_suffix` VARCHAR(255) NULL;
ALTER TABLE `blog_posts` ADD COLUMN `author_user_id` VARCHAR(255) NULL;
ALTER TABLE `blog_posts` ADD COLUMN `image_file_id` VARCHAR(255) NULL;
ALTER TABLE `blog_posts` ADD COLUMN `image_url` MEDIUMTEXT NULL;
ALTER TABLE `blog_posts` ADD COLUMN `image_alt` MEDIUMTEXT NULL;
ALTER TABLE `blog_posts` ADD COLUMN `image_width` INT NULL;
ALTER TABLE `blog_posts` ADD COLUMN `image_height` INT NULL;
ALTER TABLE `blog_posts` ADD COLUMN `template_suffix` VARCHAR(255) NULL;
ALTER TABLE `blog_posts` ADD COLUMN `announced_at` DATETIME(3) NULL;
UPDATE `blog_posts` SET `announced_at` = `published_at`
  WHERE `status` = 'published' AND `published_at` <= CURRENT_TIMESTAMP(3);
CREATE TABLE IF NOT EXISTS `blog_post_revisions` (
  `id` VARCHAR(64) NOT NULL,
  `store_id` VARCHAR(64) NOT NULL,
  `handle` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `version` INT NOT NULL DEFAULT 1,
  `deleted_at` DATETIME(3) NULL,
  `post_id` VARCHAR(255) NOT NULL,
  `post_version` INT NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` MEDIUMTEXT NULL,
  `excerpt` MEDIUMTEXT NULL,
  `author_name` VARCHAR(255) NULL,
  `reason` VARCHAR(64) NOT NULL,
  `restored_from_version` INT NULL,
  `published_channels` JSON NULL,
  PRIMARY KEY (`id`)
);
CREATE INDEX idx_blog_post_revisions_scope ON `blog_post_revisions` (`store_id`);
CREATE INDEX idx_blog_post_revisions_scope_created ON `blog_post_revisions` (`store_id`, `created_at`, `id`);
CREATE UNIQUE INDEX uq_blog_post_revisions_scope_handle ON `blog_post_revisions` (`store_id`, `handle`);
CREATE INDEX idx_blog_post_revisions_post ON `blog_post_revisions` (`store_id`, `post_id`, `post_version`);
