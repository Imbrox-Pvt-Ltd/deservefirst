/**
 * apps/api · tests/content-stores.mjs
 * The content services over real tables, on MySQL and on Postgres.
 *
 * MySQL has a schema of its own beside the worktree's; Postgres has one inside
 * DF_TEST_PG_DATABASE, made from the manifest and dropped afterwards. Not a
 * `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import { randomUUID } from 'node:crypto';

import { buildEntityDdl, buildToolkitDdl } from '../dist/core/database/schema-builder.js';
import { createMysqlPool, joinable, MysqlExecutor } from '../dist/core/database/index.js';
import { createToolkitPorts, SqlFieldValueRepository } from '../dist/core/entity-toolkit/index.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { withRequestContext } from '../dist/core/tenant-context/index.js';
import { MetaobjectService, NO_EXTRAS, PageService, RecordFields } from '../dist/modules/content/application/index.js';
import { contentManifest } from '../dist/modules/content/content.manifest.js';
import {
  SqlDefinitionRepository, SqlEntryRepository, SqlFieldIndex, SqlFieldLists, SqlPageRepository,
} from '../dist/modules/content/infrastructure/index.js';
import { psqlPool } from './psql-sessions.mjs';
import { worktreeDatabase } from './stack.mjs';

const ENTITIES = [
  'MetaobjectDefinition', 'MetaobjectEntry', 'Page', 'Blog', 'BlogPost',
  'ContentFieldValue', 'ContentReference', 'ContentIndexRun',
];
const entities = contentManifest.entities.filter(({ name }) => ENTITIES.includes(name));
const SCOPED = [...entities.map(({ tableName }) => tableName), 'pages_metafields', 'blogs_metafields', 'blog_posts_metafields'];

export async function mysqlStores(suffix) {
  const url = await worktreeDatabase(suffix);
  const pool = await createMysqlPool(url);
  return { name: 'MySQL', dialect: mysqlDialect, executor: new MysqlExecutor({ pool }), end: () => pool.end(), url };
}

/** `fresh: false` goes on with the tables an earlier run left. */
export async function postgresStores(database, schema, { fresh = true } = {}) {
  const pool = psqlPool(database, schema);
  const stores = {
    name: 'Postgres', dialect: postgresDialect, executor: pool, raw: pool.raw,
    end: async () => {
      // With a limit: psql left waiting keeps this process, and the run it is part of, for good.
      const late = new Promise((_, reject) => { setTimeout(() => reject(new Error('Postgres did not answer in 20 seconds')), 20_000).unref(); });
      try {
        await Promise.race([pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`), late]);
      } finally {
        pool.end();
      }
    },
  };
  if (!fresh) return stores;
  await pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema};`);
  const ddls = entities.flatMap((entity) => {
    const resource = contentManifest.resources.find((candidate) => candidate.entity === entity.name) ?? { fields: [] };
    return [buildEntityDdl(postgresDialect, entity, resource), ...buildToolkitDdl(postgresDialect, entity)];
  });
  await pool.raw(ddls.flatMap((ddl) => [ddl.createTable, ...ddl.indexes.map(({ sql }) => sql)]).map((sql) => `${sql};`).join('\n'));
  await pool.raw('CREATE TABLE stores (id text PRIMARY KEY, deleted_at timestamptz);');
  return stores;
}

/** One shop's worth of services. `spoil(sql)` may throw where a statement would run. */
export function shopOn({ dialect, executor }, { pageFields = () => [], spoil = () => {}, timeZone = 'UTC', few } = {}) {
  const spoiled = (inner) => ({
    query: async (sql, parameters) => (spoil(sql), inner.query(sql, parameters)),
    execute: async (sql, parameters) => (spoil(sql), inner.execute(sql, parameters)),
    ...(inner.begin ? { begin: async () => spoiled(await inner.begin()) } : {}),
    ...(inner.commit ? { commit: () => inner.commit(), rollback: () => inner.rollback() } : {}),
  });
  const db = joinable(spoiled(executor));
  const query = new Query(db, dialect, { storeScopedTables: SCOPED });
  const events = { emit: async () => {} };
  const definitions = new SqlDefinitionRepository(db, dialect);
  const entries = new SqlEntryRepository(db, dialect);
  const customFields = async (owner) => (owner === 'page' ? pageFields() : []);
  const index = new SqlFieldIndex(query, { definition: (id) => definitions.findById(id), customFields });
  const lists = new SqlFieldLists(query, index, async () => timeZone, few);
  const service = new MetaobjectService(
    definitions, entries, createToolkitPorts({ executor: db, events, dialect, ownerEntity: 'MetaobjectEntry', ownerTable: 'metaobject_entries' }),
    async () => true, { ...NO_EXTRAS, index },
  );
  const pageRows = new SqlPageRepository(db, dialect);
  const recordFields = new RecordFields('page', { list: customFields }, new SqlFieldValueRepository(db, 'pages_metafields', dialect), {
    entries: async () => [], file: async () => null,
  });
  const pages = new PageService(
    pageRows, createToolkitPorts({ executor: db, events, dialect, ownerEntity: 'Page' }),
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, recordFields, undefined, undefined, index,
  );
  return { query, index, lists, service, pages, pageRows, entries, definitions };
}

export const newStore = () => `store-${randomUUID()}`;
export const within = (storeId, work) =>
  withRequestContext({
    storeId, organizationId: 'org', userId: null, permissions: [], accessType: 'staff', requestId: 'test',
  }, work);
