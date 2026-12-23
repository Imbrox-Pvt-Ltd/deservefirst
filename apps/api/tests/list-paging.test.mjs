/**
 * Core · tests/list-paging.test.mjs
 * A list walked to its end and all the way back, on a real database.
 *
 * Every page must be the one that was there on the way out. Previous used to
 * answer page one from anywhere, and the SQL looked right: only running it
 * over rows that tie, and rows with no value, says whether a boundary holds.
 *
 * MySQL runs when DATABASE_URL names a server, in this worktree’s own schema.
 * Postgres runs when DF_TEST_PG_DATABASE names a database this may write to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, describe, test } from 'node:test';

import { ListEngine } from '../dist/core/list-engine/index.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { skipNote, worktreeDatabase } from './stack.mjs';

const TABLE = 'list_paging_check';
const STORE = 'store-paging';

const resource = {
  name: 'Row', entity: 'Row', pluralName: 'Rows', urlSegment: 'rows',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', sortable: true, searchable: true },
    { name: 'kind', type: 'enum', values: ['a', 'b'], filterable: true },
    { name: 'publishedAt', type: 'datetime', sortable: true, emptyLast: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: false, rest: false, visibility: 'internal' },
  screens: [], permissions: { read: 'x', write: 'x' },
};

/** Titles repeat, dates repeat, a third have no date, and ids are not in order. */
const ROWS = Array.from({ length: 23 }, (_, i) => ({
  id: `r-${String((i * 7) % 23).padStart(2, '0')}`,
  title: `Title ${i % 4}`,
  kind: i % 2 ? 'a' : 'b',
  published_at: i % 3 === 0 ? null : `2026-01-0${1 + (i % 5)} 10:00:00`,
  created_at: `2026-02-0${1 + (i % 3)} 08:00:00`,
}));

const text = (value) => (value === null ? 'NULL' : `'${value}'`);
const setup = [
  `DROP TABLE IF EXISTS ${TABLE}`,
  `CREATE TABLE ${TABLE} (id VARCHAR(64) PRIMARY KEY, store_id VARCHAR(64), version INT, title VARCHAR(255), kind VARCHAR(16),
    published_at TIMESTAMP(3) NULL, created_at TIMESTAMP(3) NULL, deleted_at TIMESTAMP(3) NULL)`,
  `INSERT INTO ${TABLE} (id, store_id, version, title, kind, published_at, created_at, deleted_at) VALUES ${[
    ...ROWS.map((r) => [r.id, STORE, '1', r.title, r.kind, r.published_at, r.created_at, null]),
    // Neither of these may ever be counted into a page.
    ['r-gone', STORE, '1', 'Title 1', 'a', null, '2026-02-01 08:00:00', '2026-03-01 08:00:00'],
    ['r-other', 'store-else', '1', 'Title 1', 'a', null, '2026-02-01 08:00:00', null],
  ].map((values) => `(${values.map(text).join(', ')})`).join(', ')}`,
];

const engines = {
  async mysql() {
    const url = await worktreeDatabase();
    if (!url) return console.log(skipNote('database server', 'DATABASE_URL'));
    const pool = await createMysqlPool(url);
    for (const sql of setup) await pool.query(sql);
    return {
      dialect: mysqlDialect,
      query: async (sql, parameters) => (await pool.query(sql, [...parameters]))[0],
      close: async () => {
        await pool.query(`DROP TABLE IF EXISTS ${TABLE}`);
        await pool.end();
      },
    };
  },
  async postgres() {
    const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
    if (!database) return console.log(skipNote('Postgres database', 'DF_TEST_PG_DATABASE'));
    const psql = (sql) =>
      execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtAc', `SET TIME ZONE 'UTC'; ${sql}`], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
    for (const sql of setup) psql(sql);
    const literal = (value) =>
      typeof value === 'number' ? String(value) : value instanceof Date ? text(value.toISOString()) : text(value);
    return {
      dialect: postgresDialect,
      query: async (sql, parameters) =>
        JSON.parse(psql(`SELECT COALESCE(json_agg(q), '[]') FROM (${sql.replace(/\$(\d+)/g, (_, n) => literal(parameters[n - 1]))}) q`)),
      close: async () => void psql(`DROP TABLE IF EXISTS ${TABLE}`),
    };
  },
};

/** The order a reader expects, worked out here and not by the code under test. */
function expected(field, direction, keep) {
  const column = { title: 'title', publishedAt: 'published_at', createdAt: 'created_at' }[field];
  const turn = direction === 'asc' ? 1 : -1;
  const by = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return ROWS.filter(keep)
    .sort((a, b) =>
      a[column] === null || b[column] === null
        ? Number(a[column] === null) - Number(b[column] === null) || turn * by(a.id, b.id)
        : turn * (by(a[column], b[column]) || by(a.id, b.id)))
    .map((row) => row.id);
}

const FILTERS = [
  ['no filter', {}, () => true],
  ['a filter', { filters: [{ field: 'kind', operator: ':', value: 'a' }] }, (row) => row.kind === 'a'],
  ['a search', { text: 'Title 2' }, (row) => row.title === 'Title 2'],
];

for (const [name, open] of Object.entries(engines)) {
  describe(`paging on ${name}`, { concurrency: 1 }, () => {
    let db;
    before(async () => { db = await open(); });
    after(async () => { await db?.close(); });

    const page = (query) =>
      new ListEngine(db).listForStore(STORE, {
        resource, tableName: TABLE, dialect: db.dialect,
        query: { text: '', filters: [], columns: [], cursor: null, before: null, ...query },
      });
    const ids = (result) => result.nodes.map((row) => row.id);

    for (const field of ['title', 'publishedAt', 'createdAt']) {
      for (const direction of ['asc', 'desc']) {
        for (const [label, query, keep] of FILTERS) {
          test(`${field} ${direction}, ${label}: out to the end and back again`, async (t) => {
            if (!db) return t.skip();
            const want = expected(field, direction, keep);
            for (const limit of [1, 4, 5]) {
              const ask = async (more) => {
                const asked = await page({ ...query, sort: { field, direction }, limit, withTotalCount: true, ...more });
                assert.equal(asked.totalCount, want.length, 'the total is of the whole list');
                return asked;
              };
              const out = [await ask({})];
              while (out.at(-1).pageInfo.hasNextPage) out.push(await ask({ cursor: out.at(-1).pageInfo.endCursor }));
              assert.deepEqual(out.flatMap(ids), want, 'forward visits each row once, in order');
              assert.equal(out[0].pageInfo.hasPreviousPage, false);

              for (let at = out.length - 1; at > 0; at -= 1) {
                const back = await ask({ before: out[at].pageInfo.startCursor });
                assert.deepEqual(ids(back), ids(out[at - 1]), `limit ${limit}: page ${at} from page ${at + 1}`);
                assert.deepEqual(
                  [back.pageInfo.hasPreviousPage, back.pageInfo.hasNextPage], [at > 1, true], `limit ${limit}: page ${at}`,
                );
                assert.equal(back.pageInfo.startCursor, out[at - 1].pageInfo.startCursor);
                assert.equal(back.pageInfo.endCursor, out[at - 1].pageInfo.endCursor);
              }
            }
          });
        }
      }
    }

    test('a cursor nobody can read is the first page, whichever way it points', async (t) => {
      if (!db) return t.skip();
      const first = await page({ limit: 4 });
      for (const way of ['cursor', 'before']) {
        const asked = await page({ limit: 4, [way]: 'not-a-cursor' });
        assert.deepEqual(ids(asked), ids(first));
        assert.equal(asked.pageInfo.hasPreviousPage, false);
      }
    });
  });
}
