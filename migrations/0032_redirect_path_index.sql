-- 0032 · redirect path index
--
-- Applied once, in order, and never edited afterwards: the runner stores this
-- file's checksum and refuses to continue if it changes.
--
-- Every missing page asks whether its address was moved. It is found by this
-- index instead of by reading all of the store's redirects.

CREATE INDEX idx_url_redirects_path ON `url_redirects` (`store_id`, `path`);
