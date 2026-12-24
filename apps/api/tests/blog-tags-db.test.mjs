/**
 * apps/api · tests/blog-tags-db.test.mjs
 * The tags somebody writing a post is offered first are the ones on the most
 * posts, counted over real tables on MySQL and on Postgres.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { SqlBlogPostTags } from '../dist/modules/content/infrastructure/sql-blog-post-parts.repository.js';
import { mysqlStores, newStore, postgresStores, within } from './content-stores.mjs';
import { OWN_API_WANTED } from './own-api.mjs';
import { skipNote } from './stack.mjs';

const pg = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
const ENGINES = [
  { name: 'MySQL', skip: !OWN_API_WANTED && skipNote('stack', 'API_TEST_URL and DATABASE_URL'), open: () => mysqlStores('_tags') },
  { name: 'Postgres', skip: !pg && skipNote('Postgres database', 'DF_TEST_PG_DATABASE'), open: () => postgresStores(pg, 'blog_tags_check') },
];

for (const { name, skip, open } of ENGINES) {
  describe(`tags of posts on ${name}`, { skip, timeout: 300_000 }, () => {
    let stores;
    before(async () => { stores = await open(); });
    after(() => stores?.end());

    test('by name, or the most used first; not those of a deleted post or another store', async () => {
      const mark = (at) => (stores.name === 'Postgres' ? `$${at}` : '?');
      const post = async (store, id, words, { blog = 'b1', deleted = false } = {}) => {
        await stores.executor.execute(
          `INSERT INTO blog_posts (id, store_id, blog_id, title, handle, status, deleted_at) VALUES (${[1, 2, 3, 4, 5, 6, 7].map(mark).join(', ')})`,
          [id, store, blog, id, id, 'draft', deleted ? '2026-01-01 00:00:00' : null],
        );
        await within(store, () => new SqlBlogPostTags(stores.executor, stores.dialect).replace(id, words));
      };
      const [mine, other] = [newStore(), newStore()];
      const id = (at) => `${mine}-${at}`;
      await post(mine, id(1), ['wool', 'linen', 'apron']);
      await post(mine, id(2), ['wool', 'linen'], { blog: 'b2' });
      await post(mine, id(3), ['wool'], { blog: 'b2' });
      await post(mine, id(4), ['gone', 'linen', 'apron'], { deleted: true });
      await post(other, `${other}-1`, ['theirs']);

      const all = (options) => within(mine, () => new SqlBlogPostTags(stores.executor, stores.dialect).all(options));
      assert.deepEqual(await all({}), ['apron', 'linen', 'wool']);
      assert.deepEqual(await all({ mostUsed: true }), ['wool', 'linen', 'apron']);
      assert.deepEqual(await all({ mostUsed: true, blogId: 'b2' }), ['wool', 'linen']);
      assert.deepEqual(await all({ mostUsed: true, search: 'in' }), ['linen']);
    });
  });
}
