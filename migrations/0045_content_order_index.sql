-- 0045 · content order index
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- The lists of posts and pages show what was changed last first. They are read
-- along these indexes instead of by sorting all of a store's posts or pages.

CREATE INDEX idx_blog_posts_scope_updated ON `blog_posts` (`store_id`, `updated_at`, `id`);
CREATE INDEX idx_pages_scope_updated ON `pages` (`store_id`, `updated_at`, `id`);
