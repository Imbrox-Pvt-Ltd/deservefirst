/**
 * Catalog · tests/translation-writes.test.mjs
 * What actually reaches the table when a translation is saved (**B51-004**).
 *
 * The service tests next door drive a port that behaves the way the table is
 * supposed to. This one drives the real repository over a recording executor
 * and reads the statements, because the last three defects of this shape were
 * all in the gap between those two things: an object written where an array was
 * read (B47-001), a JSON-encoded string written where plain text was read
 * (B49-002), and a kind derived where one was passed (B51-002).
 *
 * Three claims are worth a statement each here:
 *
 *   - a save REPLACES rather than accumulating, so correcting a translation
 *     does not leave two rows the unique key was supposed to prevent;
 *   - `status` is `published`, because core's `resolveTranslation` returns
 *     published records only and anything else is a row the storefront can
 *     never serve;
 *   - `markOutdated` flags every LANGUAGE of the changed fields and nothing
 *     else — a badge that appears on fields nobody edited is a badge merchants
 *     learn to ignore.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import {
  storefrontContext,
  withRequestContext,
} from '../../../dist/core/tenant-context/index.js';
import { SqlTranslationRepository } from '../../../dist/core/entity-toolkit/index.js';

/** Records every statement, so the test can read what would have been written. */
function recorder(rows = []) {
  const seen = [];
  return {
    seen,
    executor: {
      async query(sql, parameters) {
        seen.push({ sql, parameters });
        return rows;
      },
      async execute(sql, parameters) {
        seen.push({ sql, parameters });
        return { affectedRows: 1 };
      },
    },
  };
}

const run = async (work, rows = []) => {
  const { seen, executor } = recorder(rows);
  const repository = new SqlTranslationRepository(executor, 'products_translations', mysqlDialect);
  const result = await withRequestContext(storefrontContext('store_1'), () => work(repository));
  return { seen, result };
};

test('a save replaces the row rather than adding a second one', async () => {
  const { seen } = await run((repository) =>
    repository.save('prd_1', 'fr-CA', 'title', 'Chemise en lin'),
  );

  assert.equal(seen.length, 2, 'a delete and an insert, in that order');
  assert.match(seen[0].sql, /^DELETE/);
  assert.match(seen[1].sql, /^INSERT/);
  assert.ok(seen[1].parameters.includes('Chemise en lin'));
  assert.ok(seen[1].parameters.includes('fr-CA'));
  assert.ok(seen[1].parameters.includes('title'));
});

test('what is written is PUBLISHED, or nothing will ever read it back', async () => {
  /**
   * **The falsification worth keeping.** Core's `resolveTranslation` filters on
   * `status === 'published'`, so a row written as `draft` would round-trip
   * perfectly through this panel and be invisible to every storefront reader —
   * a translation that exists in the table and not on the page.
   */
  const { seen } = await run((repository) =>
    repository.save('prd_1', 'fr-CA', 'title', 'Chemise en lin'),
  );

  assert.ok(
    seen[1].parameters.includes('published'),
    `expected "published" among ${JSON.stringify(seen[1].parameters)}`,
  );
});

test('the tenant is written on the row rather than left to the caller', async () => {
  const { seen } = await run((repository) => repository.save('prd_1', 'fr-CA', 'title', 'x'));
  assert.ok(seen[1].parameters.includes('store_1'));
});

test('a save clears needs-review — the merchant just looked at both', async () => {
  const { seen } = await run((repository) => repository.save('prd_1', 'fr-CA', 'title', 'x'));
  assert.match(seen[1].sql, /outdated/);
  assert.ok(
    seen[1].parameters.includes(false) || seen[1].parameters.includes(0),
    `expected a false outdated among ${JSON.stringify(seen[1].parameters)}`,
  );
});

test('a save that says what it saw changes that row and no other, in one statement', async () => {
  const saved = await run((repository) => repository.save('prd_1', 'fr-CA', 'title', 'x', 'tr_1'));
  assert.equal(saved.result, true);
  assert.equal(saved.seen.length, 1);
  assert.match(saved.seen[0].sql, /^UPDATE .* SET .*`id` = \?.* WHERE .*`id` = \?/);
  assert.ok(saved.seen[0].parameters.includes('tr_1'));

  const cleared = await run((repository) => repository.clear('prd_1', 'fr-CA', 'title', 'tr_1'));
  assert.match(cleared.seen[0].sql, /^DELETE .*`id` = \?/);

  // Nothing was seen: a plain insert, so a row that came meanwhile stops it.
  const first = await run((repository) => repository.save('prd_1', 'fr-CA', 'title', 'x', null));
  assert.deepEqual(first.seen.map(({ sql }) => sql.split(' ')[0]), ['INSERT']);
});

test('marking outdated updates the changed fields in every language', async () => {
  /**
   * Every locale at once, and only the fields that moved. Scoped by owner, so
   * one product's edit cannot flag another's.
   */
  const { seen } = await run((repository) =>
    repository.markOutdated('prd_1', ['title', 'handle']),
  );

  assert.equal(seen.length, 1);
  assert.match(seen[0].sql, /^UPDATE/);
  assert.match(seen[0].sql, /outdated/);
  assert.match(seen[0].sql, /IN \(/, 'both fields in one statement');
  assert.ok(seen[0].parameters.includes('title') && seen[0].parameters.includes('handle'));
  assert.ok(seen[0].parameters.includes('prd_1'));
  assert.ok(!/locale/.test(seen[0].sql), 'not narrowed to one language');
});

test('marking nothing outdated writes nothing at all', async () => {
  /** An edit that touched no translatable field must not issue a statement. */
  const { seen } = await run((repository) => repository.markOutdated('prd_1', []));
  assert.deepEqual(seen, []);
});

test('a stored row is read back as the panel needs it, MySQL’s 1/0 included', async () => {
  /**
   * MySQL hands back a TINYINT and Postgres a boolean. `=== true` would read
   * every MySQL row as current, and the "needs review" badge would never appear
   * on the dialect this install actually runs.
   */
  const { result } = await run(
    (repository) => repository.forOwner('prd_1', 'fr-CA'),
    [{ id: 'tr_1', field: 'title', value: 'Chemise en lin', outdated: 1 }],
  );

  assert.deepEqual(result, { title: { value: 'Chemise en lin', outdated: true, version: 'tr_1' } });
});

test('the read is scoped to one product and one language', async () => {
  const { seen } = await run((repository) => repository.forOwner('prd_1', 'fr-CA'));

  assert.ok(seen[0].parameters.includes('prd_1'));
  assert.ok(seen[0].parameters.includes('fr-CA'));
  assert.ok(seen[0].parameters.includes('store_1'), 'the tenant predicate, injected by the adapter');
});
