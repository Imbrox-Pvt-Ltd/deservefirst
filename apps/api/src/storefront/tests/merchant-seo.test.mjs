/**
 * Storefront · tests/merchant-seo.test.mjs
 * The SEO fields a merchant typed, reaching the page they typed them for.
 *
 * **B40-007.** The satellite tables have existed since each entity declared
 * `toolkit: { seo: true }`; the admin has had a panel, an endpoint and a
 * server-rendered preview of what the page would say. The storefront read none
 * of it. `pages_seo` already held five rows written by real edits, and every
 * one of those pages rendered something else — so §3.14's "editable where admin
 * SEO UI claims" was false in the most direct way: the field was editable and
 * the edit went nowhere.
 *
 * The tests below are about the MERGE, because that is where this goes wrong
 * quietly. A merchant who fills in a title and leaves the description blank
 * must get their title and the derived description; taking the row as a unit
 * would blank the half they did not fill, and it would look deliberate.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_SEO } from '../../../dist/core/entity-toolkit/index.js';
import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import {
  storefrontContext,
  withRequestContext,
} from '../../../dist/core/tenant-context/index.js';
import { guardedRecorder } from './support/guarded-recorder.mjs';

const STORE = 'store_1';

const read = async (row) => {
  const { seen, executor } = guardedRecorder(() => (row ? [row] : []));
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const seo = await withRequestContext(storefrontContext(STORE), () =>
    data.seoFor('pages', 'pg_1'),
  );
  return { seo, statement: seen[seen.length - 1] };
};

test('a record with no SEO row reads as empty, not as null', async () => {
  /**
   * `EMPTY_SEO` rather than null so a caller cannot forget the case. Every
   * field being null is what makes the per-field fallback below fall back.
   */
  const { seo } = await read(null);
  assert.deepEqual(seo, EMPTY_SEO);
});

test('the merchant’s fields come back as they were typed', async () => {
  const { seo } = await read({
    title: 'About Demo Store — our workshop',
    description: 'We have made linen in Portland since 2011.',
    canonical_url: 'https://demo.example/pages/about',
    og_image_url: 'https://demo.example/og.png',
    no_index: 1,
    no_follow: 0,
  });

  assert.equal(seo.title, 'About Demo Store — our workshop');
  assert.equal(seo.description, 'We have made linen in Portland since 2011.');
  assert.equal(seo.canonicalUrl, 'https://demo.example/pages/about');
  assert.equal(seo.ogImageUrl, 'https://demo.example/og.png');
  assert.equal(seo.noIndex, true);
  assert.equal(seo.noFollow, false);
});

test('a blank column is the same as no column', async () => {
  /**
   * The admin PATCHes `""` to clear a field — that is what pressing backspace
   * and saving produces. An empty string reaching the merge as a VALUE would
   * win over the derived description and blank the page's summary, which is
   * the opposite of what clearing a field means.
   */
  const { seo } = await read({
    title: '   ',
    description: '',
    canonical_url: null,
    og_image_url: '',
    no_index: 0,
    no_follow: 0,
  });

  assert.equal(seo.title, null);
  assert.equal(seo.description, null);
  assert.equal(seo.ogImageUrl, null);
});

test('the read is scoped to one store and one owner', async () => {
  /**
   * The tenant predicate is the adapter's, not this method's — but it has to
   * be there. `owner_id` is a row id and ids do not collide by accident, but
   * they can be GUESSED, and a satellite table keyed only by owner would serve
   * one store's meta description to another's page.
   */
  const { statement } = await read({ title: 'x' });

  assert.match(statement.sql, /pages_seo/);
  assert.match(statement.sql, /store_id/, statement.sql);
  assert.match(statement.sql, /owner_id/, statement.sql);
  assert.ok(statement.parameters.includes(STORE), JSON.stringify(statement.parameters));
});

test('only the declared columns are read', async () => {
  /**
   * Never `SELECT *`. The satellite table is provisioned by the toolkit and
   * gains columns when the toolkit does; a star would put whatever arrives next
   * onto a public page.
   */
  const { statement } = await read({ title: 'x' });

  assert.ok(!/SELECT \*/.test(statement.sql), statement.sql);
  for (const column of ['title', 'description', 'canonical_url', 'og_image_url', 'no_index']) {
    assert.match(statement.sql, new RegExp(column), `${column} is projected`);
  }
});

test('seoFor refuses to run without a store', async () => {
  const { executor } = guardedRecorder(() => []);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);

  await assert.rejects(() => data.seoFor('pages', 'pg_1'), /store/i);
});
