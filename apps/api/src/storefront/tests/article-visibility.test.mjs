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
 * **Batch 30 moved the rule from a SQL fragment to an expression.** It used to
 * be a string this file matched with a regular expression; it is now a
 * `Condition` the Query Adapter compiles, so these tests COMPILE it and read
 * the result. That is the stronger claim: a fragment can look right and be
 * assembled wrong, and only the compiled statement reaches a reader.
 *
 * The coverage test stays, because the failure it catches is a NEW query
 * written later that filters on status alone — which is exactly how the
 * original bug arrived.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { Binder } from '../../../dist/core/database/bind.js';
import { mysqlDialect, postgresDialect } from '../../../dist/core/list-engine/dialect.js';
import { LIVE_ARTICLE } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';

const source = readFileSync(
  new URL('../infrastructure/sql-storefront-data.ts', import.meta.url),
  'utf8',
);

/** Compiles the predicate the way a statement would. */
const compiled = (dialect, alias) => {
  const bind = new Binder(dialect);
  return { sql: LIVE_ARTICLE(alias).compile({ dialect, bind }), parameters: bind.parameters };
};

test('the predicate requires a date AND that it has arrived', () => {
  const { sql } = compiled(mysqlDialect);

  assert.match(sql, /`published_at` IS NOT NULL/, 'a published post with no date is not live');
  assert.match(sql, /`published_at` <= CURRENT_TIMESTAMP\(3\)/, 'the date has to have arrived');
  // Both halves, joined — either one alone lets a scheduled post through.
  assert.match(sql, / AND /);
});

test('the predicate spells its clock for each engine', () => {
  /**
   * `CURRENT_TIMESTAMP(3)` is a MySQL spelling. A bare `CURRENT_TIMESTAMP`
   * there is whole seconds, and `published_at` is `(3)` — so the "portable"
   * form would compare a millisecond column against a truncated clock.
   */
  assert.match(compiled(postgresDialect).sql, /"published_at" <= CURRENT_TIMESTAMP\b/);
  assert.match(compiled(mysqlDialect).sql, /`published_at` <= CURRENT_TIMESTAMP\(3\)/);
});

test('the predicate qualifies its column when a statement joins', () => {
  // `articleByHandle` joins posts to blogs; an unqualified `published_at`
  // there is ambiguous, and ambiguous is a runtime error on one engine and a
  // silently wrong column on another.
  assert.match(compiled(mysqlDialect, 'a').sql, /`a`\.`published_at`/);
});

test('the predicate binds nothing, so it cannot shift a statement’s parameters', () => {
  // The clock is SQL, not a value. A bound timestamp would be the application's
  // clock rather than the database's, and two servers drifting apart would
  // disagree about which posts are live.
  assert.deepEqual(compiled(mysqlDialect).parameters, []);
});

test('every read of posts in this file also applies the rule', () => {
  /**
   * Source-level on purpose: this is a claim about the FILE, not about one
   * statement. A method added later that reads `blog_posts` and filters on
   * status alone is the regression, and only reading the whole file can see it.
   *
   * Both forms count — the adapter chains migrated in Batch 30, and the
   * template literals not yet migrated.
   */
  /**
   * Split at METHOD boundaries, not by a window around each mention.
   *
   * A window was the first attempt and it did not work: it ran past the end of
   * its own method into the next one, picked up that method's `LIVE_ARTICLE`,
   * and reported a clean bill. A deliberately broken read — a new article query
   * with the date removed — passed. A test that cannot fail is worse than no
   * test, so the boundary is exact now.
   */
  const lines = source.split('\n');
  const methods = [];
  let current = null;

  for (const line of lines) {
    if (/^  (?:async |private |private async )?[a-zA-Z][A-Za-z0-9]*\(/.test(line)) {
      if (current) methods.push(current.join('\n'));
      current = [line];
    } else if (current) {
      current.push(line);
    }
  }
  if (current) methods.push(current.join('\n'));

  /**
   * `blog_posts`, not `blog_posts_translations` (**B62-002**).
   *
   * The satellites are named after the table they hang off, so a plain
   * `includes('blog_posts')` matched a read of `blog_posts_translations` —
   * which selects a merchant's translated handles, filters on the
   * TRANSLATION's `status = 'published'`, and has no `published_at` to apply a
   * date to. The rule reported a violation for a statement that reads no posts
   * at all.
   *
   * Narrowed rather than exempted, for the reason B56-003 gives: an allowlist
   * entry hides the next real one behind it. `(?!_)` keeps every read of the
   * posts table — adapter chain or template literal — and drops the three
   * satellites named after it.
   */
  /**
   * The question the other way round: when is the next one due? It asks for
   * hidden posts by design, so it may take their date and nothing else.
   */
  const onlyWhenNext = (method) =>
    /\.select\('published_at'\)/.test(method) && /compare\(col\('published_at'\), '>', sqlNow\(\)\)/.test(method);
  assert.equal(methods.filter(onlyWhenNext).length, 1);

  const reads = methods.filter(
    (method) => /blog_posts(?!_)/.test(method) && /'published'/.test(method) && !onlyWhenNext(method),
  );

  assert.ok(reads.length >= 3, `found ${reads.length} statements reading published posts`);
  for (const read of reads) {
    assert.match(
      read,
      /LIVE_ARTICLE/,
      `a statement reads published posts without the date:\n${read.slice(0, 240)}`,
    );
  }
});
