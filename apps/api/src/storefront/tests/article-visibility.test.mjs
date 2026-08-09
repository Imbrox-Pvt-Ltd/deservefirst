/**
 * Storefront · tests/article-visibility.test.mjs
 * A scheduled post is not a published one.
 *
 * `blog.ts` has carried `isVisible` and this warning since it was written: "a
 * storefront that filtered on status alone would publish every scheduled post
 * immediately, which is the whole point of scheduling and exactly the bug that
 * would reach a customer before anybody noticed."
 *
 * Every storefront read filtered on status alone. A post dated next Friday was
 * readable today — proven against the seed, where "Scheduled announcement" is
 * dated three days out and was being served.
 *
 * These pin the rule at the layer that has to enforce it. The SQL is checked
 * rather than the rows, because these queries paginate and count: filtering
 * after the fact would return short pages and wrong totals, which is a quieter
 * version of the same bug.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../infrastructure/sql-storefront-data.ts', import.meta.url),
  'utf8',
);

/** Every statement in the file that reads posts. */
const articleQueries = source
  .split(/`/)
  .filter((chunk) => chunk.includes('blog_posts') && /SELECT|FROM/i.test(chunk));

test('the file reads posts in more than one place — so the rule cannot live in one', () => {
  assert.ok(articleQueries.length >= 3, `found ${articleQueries.length} article statements`);
});

test('every statement that reads posts also checks the date', () => {
  /**
   * The failure this catches is a NEW query written later that filters on
   * status alone — which is exactly how the original bug arrived.
   */
  for (const query of articleQueries) {
    if (!/status.*=\s*'published'/s.test(query)) continue;
    assert.match(
      query,
      /LIVE_ARTICLE/,
      `a statement reads published posts without the date:\n${query.slice(0, 200)}`,
    );
  }
});

test('the predicate requires a date AND that it has arrived', () => {
  const predicate = /const LIVE_ARTICLE[\s\S]{0,400}?\};/.exec(source)?.[0] ?? '';
  assert.match(predicate, /IS NOT NULL/, 'a published post with no date is not live');
  assert.match(predicate, /<=\s*CURRENT_TIMESTAMP/, 'the date has to have arrived');
});
