/**
 * Core · tests/list-engine.test.mjs
 * The list engine is inherited by every screen, so a bug here is a bug
 * everywhere. These pin the two properties that matter most: every statement is
 * tenant-scoped, and every value is a bound parameter.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_LIST_QUERY, parseListQuery } from '@deservefirst/contracts';

import {
  compileCountQuery,
  compileListQuery,
  decodeCursor,
  encodeCursor,
  ListEngine,
  UnknownFilterFieldError,
  UnknownSortFieldError,
} from '../dist/core/list-engine/index.js';

const resource = {
  name: 'Product',
  entity: 'Product',
  pluralName: 'Products',
  urlSegment: 'products',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', filterable: true, sortable: true, searchable: true },
    { name: 'vendor', type: 'string', filterable: true, sortable: true, searchable: true },
    { name: 'status', type: 'enum', filterable: true, values: ['draft', 'active'] },
    { name: 'price', type: 'money', filterable: true, sortable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'internalNote', type: 'string', visibility: 'internal' },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail'],
  permissions: { read: 'catalog.read', write: 'catalog.write' },
};

const compile = (search, extra = {}) =>
  compileListQuery({
    resource,
    tableName: 'products',
    storeId: 'store-1',
    query: parseListQuery(new URLSearchParams(search)),
    ...extra,
  });

test('every query is store-scoped as its first predicate', () => {
  /**
   * Asserted as a property rather than as text. The compiler moved onto the
   * Query Adapter, which parenthesises conditions — so `WHERE "store_id" = $1`
   * is now `WHERE ("store_id" = $1) AND …`. What must not change is that the
   * tenant is the FIRST predicate and the first bound value, which is what the
   * positional drivers actually depend on.
   */
  const compiled = compile('');
  assert.match(compiled.sql, /WHERE\s*\(\s*"store_id" = \$1/);
  assert.equal(compiled.parameters[0], 'store-1');
  assert.ok(
    compiled.sql.indexOf('store_id') < compiled.sql.indexOf('deleted_at'),
    'the tenant predicate comes before every other one',
  );
});

test('soft-deleted rows are invisible unless explicitly requested', () => {
  assert.match(compile('').sql, /"deleted_at" IS NULL/);
  assert.doesNotMatch(compile('', { includeDeleted: true }).sql, /"deleted_at" IS NULL/);
});

test('filter values are bound parameters, never interpolated', () => {
  const compiled = compile('query=' + encodeURIComponent('vendor:"Acme Corp" status:active'));
  assert.ok(!compiled.sql.includes('Acme'), 'value must not appear in the SQL text');
  assert.ok(compiled.parameters.includes('Acme Corp'));
  assert.ok(compiled.parameters.includes('active'));
});

test('an injection attempt travels as data, not as SQL', () => {
  const compiled = compile('query=' + encodeURIComponent(`vendor:"'; DROP TABLE products; --"`));
  assert.ok(!compiled.sql.includes('DROP TABLE'));
  assert.ok(compiled.parameters.some((value) => String(value).includes('DROP TABLE')));
});

test('text equality is case-insensitive because users do not think in case', () => {
  assert.match(compile('query=vendor%3Aacme').sql, /lower\("vendor"\) = lower\(\$\d+\)/);
});

test('comparison operators map to SQL', () => {
  // Money compares on its integer amount column, never on the currency —
  // ordering by currency is meaningless and filtering it would match nothing.
  assert.match(compile('query=price%3A%3E100').sql, /"price_amount_minor" > \$/);
  assert.match(compile('query=price%3A%3C%3D50').sql, /"price_amount_minor" <= \$/);
  assert.match(compile('query=status%3A%21archived').sql, /"status" <> \$/);
});

test('free text searches only the declared searchable fields', () => {
  const compiled = compile('query=branzino');
  // Both searchable fields, joined by OR — asserted per field so the adapter's
  // extra parentheses do not make this about punctuation.
  assert.match(compiled.sql, /"title" ILIKE \$\d+/);
  assert.match(compiled.sql, /"vendor" ILIKE \$\d+/);
  assert.match(compiled.sql, / OR /);
  assert.equal(
    compiled.parameters.filter((value) => value === '%branzino%').length,
    2,
    'bound once per clause — a positional driver consumes one parameter per placeholder',
  );
  // status is filterable but not searchable, so it must not appear here.
  assert.doesNotMatch(compiled.sql, /"status" ILIKE/);
});

test('filtering or sorting on an undeclared field is refused', () => {
  assert.throws(() => compile('query=secret%3Ayes'), UnknownFilterFieldError);
  assert.throws(() => compile('order=internalNote+asc'), UnknownSortFieldError);
});

test('ordering is always total — the id breaks ties', () => {
  const compiled = compile('order=title asc');
  assert.match(compiled.sql, /ORDER BY "title" ASC, "id" ASC/);
});

test('sort defaults to newest first', () => {
  assert.match(compile('').sql, /ORDER BY "created_at" DESC, "id" DESC/);
});

test('camelCase field names map to snake_case columns', () => {
  assert.match(compile('order=createdAt asc').sql, /ORDER BY "created_at" ASC/);
});

test('one extra row is fetched so a next page can be detected', () => {
  const compiled = compile('limit=25');
  assert.equal(compiled.limit, 26);
  // The adapter BINDS the limit rather than inlining it. A number the
  // application chose would probably be safe to interpolate, and "probably
  // safe" is how the other interpolation gets written later.
  assert.match(compiled.sql, /LIMIT \$\d+/);
  assert.ok(compiled.parameters.includes(26), compiled.parameters);
});

test('page size is clamped to the documented ceiling', () => {
  assert.equal(compile('limit=100000').limit, 251);
});

test('a cursor becomes a keyset predicate, not an offset', () => {
  /**
   * The row-value form `(sort, id) < (?, ?)` became the expanded
   * `sort < ? OR (sort = ? AND id < ?)`. Identical meaning, and it does not
   * depend on a syntax the two engines spell differently — which is the whole
   * reason the compiler moved onto the adapter.
   */
  const cursor = encodeCursor({ sortValue: '2026-01-01T00:00:00.000Z', id: 'p-42' });
  const compiled = compile(`after=${cursor}&order=createdAt desc`);

  assert.match(compiled.sql, /"created_at" < \$\d+/);
  assert.match(compiled.sql, /"created_at" = \$\d+/);
  assert.match(compiled.sql, /"id" < \$\d+/);
  assert.ok(!compiled.sql.includes('OFFSET'), 'offset pagination is never emitted');
  assert.ok(compiled.parameters.includes('p-42'));
});

test('cursor direction flips with sort direction', () => {
  const cursor = encodeCursor({ sortValue: 'a', id: '1' });
  const ascending = compile(`after=${cursor}&order=title asc`).sql;
  const descending = compile(`after=${cursor}&order=title desc`).sql;

  assert.match(ascending, /"title" > \$\d+/);
  assert.match(ascending, /"id" > \$\d+/);
  assert.match(descending, /"title" < \$\d+/);
  assert.match(descending, /"id" < \$\d+/);
});

test('a malformed cursor returns the first page instead of throwing', () => {
  assert.equal(decodeCursor('not-a-cursor'), null);
  const compiled = compile('after=not-a-cursor');
  assert.doesNotMatch(compiled.sql, /\("created_at", "id"\)/);
});

test('cursors round-trip', () => {
  const position = { sortValue: '2026-08-04T12:00:00.000Z', id: 'gid-99' };
  assert.deepEqual(decodeCursor(encodeCursor(position)), position);
});

test('column selection always includes id and the sort column', () => {
  const compiled = compile('selectedColumns=title&order=vendor asc');
  assert.match(compiled.sql, /SELECT [^\n]*"id"/);
  assert.match(compiled.sql, /"vendor"/);
  assert.match(compiled.sql, /"title"/);
});

test('unknown requested columns are ignored rather than injected', () => {
  const compiled = compile('selectedColumns=title,"; DROP TABLE x; --');
  assert.ok(!compiled.sql.includes('DROP TABLE'));
});

test('the count query reuses the same predicates and parameters', () => {
  const options = {
    resource,
    tableName: 'products',
    storeId: 'store-1',
    query: parseListQuery(new URLSearchParams('query=vendor%3Aacme')),
  };
  const counted = compileCountQuery(options);
  assert.match(counted.sql, /SELECT COUNT\(\*\)::int AS "total"/);
  assert.match(counted.sql, /"store_id" = \$1/);
  assert.ok(counted.parameters.includes('store-1'));
  assert.ok(!counted.sql.includes('ORDER BY'));
  assert.ok(!counted.sql.includes('LIMIT'), 'counting a page is not counting the rows');

  /**
   * The count is built from the same CONDITIONS, not sliced out of the list
   * SQL's text. The old version searched for `WHERE` and `ORDER BY` and took
   * what lay between them — correct only for as long as the shape never
   * changed. Same filter value, same tenant, in the same order.
   */
  const listed = compileListQuery(options);
  assert.deepEqual(counted.parameters, listed.parameters.slice(0, counted.parameters.length));
});

// --- the cursor is built from a COLUMN, not a field name --------------------

test('the compiled query reports the physical sort column', () => {
  /**
   * B29-002, in one assertion.
   *
   * A cursor is built from a ROW, and a row from the driver is keyed by
   * column — `created_at`, not `createdAt`. `ListEngine` read
   * `compiled.sort.field` off it, got `undefined`, serialised that to an empty
   * string, and produced a cursor whose sort value was empty. On the default
   * DESC sort `created_at < ''` matches nothing, so **page two of every list
   * screen on the platform came back empty** while the UI still offered a Next
   * button.
   *
   * The compiler knows the column — it just never handed it over.
   */
  assert.equal(compile('').sortColumn, 'created_at');
  assert.equal(compile('order=title asc').sortColumn, 'title');
  // Money sorts on the amount, never the currency.
  assert.equal(compile('order=price desc').sortColumn, 'price_amount_minor');
});

test('the sort column is one of the columns actually selected', () => {
  // Otherwise the row a cursor is built from does not carry the value.
  for (const search of ['', 'order=title asc', 'columns=status']) {
    const compiled = compile(search);
    assert.ok(
      compiled.selectedColumns.includes(compiled.sortColumn),
      `${compiled.sortColumn} must be projected — got ${compiled.selectedColumns.join(', ')}`,
    );
  }
});

// --- a sortable field that may be empty ---------------------------------------

test('a field that says its empty rows come last orders and pages by that', () => {
  const dated = {
    ...resource,
    fields: [...resource.fields, { name: 'publishedAt', type: 'datetime', sortable: true, emptyLast: true }],
  };
  const page = (search) => compile(search, { resource: dated }).sql;

  // The same words on both engines, whichever way the dates run.
  for (const direction of ['ASC', 'DESC']) {
    assert.match(
      page(`order=publishedAt ${direction.toLowerCase()}`),
      new RegExp(`ORDER BY "published_at" IS NULL ASC, "published_at" ${direction}, "id" ${direction}`),
    );
  }

  const withDate = encodeCursor({ sortValue: '2026-01-01T00:00:00.000Z', id: 'p-1' });
  assert.match(page(`after=${withDate}&order=publishedAt desc`), /OR \("published_at" IS NULL\)/);

  const without = encodeCursor({ sortValue: null, id: 'p-1' });
  const tail = page(`after=${without}&order=publishedAt desc`);
  assert.match(tail, /\("published_at" IS NULL\) AND \("id" < \$\d+\)/);
  assert.doesNotMatch(tail, /"published_at" [<=>]/);
});

test('a field that does not say so keeps the order, and the index, it had', () => {
  assert.doesNotMatch(compile('order=vendor asc').sql, /IS NULL ASC/);
});

test('the total is of the whole list, on whichever page it is asked', async () => {
  const counted = [];
  const engine = new ListEngine({
    query: async (sql, parameters) => {
      if (!/COUNT\(/.test(sql)) return Array.from({ length: 3 }, (_, at) => ({ id: `r${at}`, created_at: new Date(0) }));
      counted.push([sql, parameters]);
      return [{ total: 9 }];
    },
  });
  const cursor = encodeCursor({ sortValue: '2026-01-01T00:00:00.000Z', id: 'r1' });
  for (const paging of [{}, { cursor }, { before: cursor }]) {
    const page = await engine.listForStore('s1', {
      resource, tableName: 'products', withTotalCount: true, query: { ...EMPTY_LIST_QUERY, limit: 2, ...paging },
    });
    assert.equal(page.totalCount, 9);
  }
  assert.equal(counted.length, 3);
  assert.deepEqual(counted[1], counted[0]);
  assert.deepEqual(counted[2], counted[0]);
});
