/**
 * apps/api · tests/field-type-change-postgres.test.mjs
 * A field changes kind while another session saves an entry, and two entries
 * are saved under one address, on Postgres.
 *
 * MariaDB is held to the same by field-type-change.e2e. Each transaction here
 * is a psql process of its own, so the locks are the database's. The tables
 * come from the manifest, in a schema that is dropped afterwards. Runs when
 * DF_TEST_PG_DATABASE names a database this may write to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { after, before, test } from 'node:test';

import { buildEntityDdl } from '../dist/core/database/schema-builder.js';
import { writeNamed } from '../dist/core/entity-toolkit/index.js';
import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { jobContext, withRequestContext } from '../dist/core/tenant-context/index.js';
import { contentManifest } from '../dist/modules/content/content.manifest.js';
import { SqlDefinitionRepository, SqlEntryRepository } from '../dist/modules/content/infrastructure/index.js';
import { skipNote } from './stack.mjs';

const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
const skip = !database && skipNote('Postgres database', 'DF_TEST_PG_DATABASE');
const SCHEMA = 'field_type_check';
const TABLES = ['earlier_handles', 'metaobject_definitions', 'metaobject_entries'];
const SETTINGS = `SET client_min_messages = warning; SET TIME ZONE 'UTC'; SET search_path = ${SCHEMA};`;

const literal = (value) =>
  value === null || value === undefined ? 'NULL' : typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : `'${String(value instanceof Date ? value.toISOString() : value).replaceAll("'", "''")}'`;
const filled = (sql, parameters = []) => sql.replace(/\$(\d+)/g, (_, n) => literal(parameters[n - 1]));
const psql = (sql) =>
  execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtA'], { input: `${SETTINGS}\n${sql}`, encoding: 'utf8' }).trim();

/** One psql kept open, asked one statement at a time. */
function session() {
  const child = spawn('psql', ['-d', database, '-qtA'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let heard = '';
  let said = '';
  let waiting = null;
  child.stderr.on('data', (chunk) => { said += chunk; });
  child.stdout.on('data', (chunk) => {
    heard += chunk;
    if (!heard.includes('--done--')) return;
    const [answer] = heard.split('--done--');
    heard = '';
    const { resolve, reject } = waiting;
    setImmediate(() => {
      const error = said;
      said = '';
      // The driver names the refusal by its code; psql says it in words.
      if (error) reject(Object.assign(new Error(error), /duplicate key value/.test(error) ? { code: '23505' } : {}));
      else resolve(answer.trim());
    });
  });
  const ask = (sql) => new Promise((resolve, reject) => {
    waiting = { resolve, reject };
    child.stdin.write(`${sql}\n\\echo --done--\n`);
  });
  return { ask, end: () => child.stdin.end('\\q\n') };
}
/** Rows of a locking read cannot be wrapped in a subquery's aggregate, so each is its own line. */
const talk = (ask) => ({
  query: async (sql, parameters) => {
    const text = await ask(`WITH q AS MATERIALIZED (${filled(sql, parameters)}) SELECT row_to_json(q) FROM q;`);
    return text === '' ? [] : text.split('\n').map((line) => JSON.parse(line));
  },
  execute: async (sql, parameters) => ({
    affectedRows: Number(await ask(`WITH done AS (${filled(sql, parameters)} RETURNING 1) SELECT COUNT(*) FROM done;`)),
  }),
});
const executor = {
  ...talk(async (sql) => psql(sql)),
  begin: async () => {
    const { ask, end } = session();
    await ask(`${SETTINGS} BEGIN;`);
    const close = async (word) => { await ask(word); end(); };
    return { ...talk(ask), commit: () => close('COMMIT;'), rollback: () => close('ROLLBACK;') };
  },
};

const field = (type) => ({ key: 'amount', name: 'Amount', type, required: false, description: null });
const entries = new SqlEntryRepository(executor, postgresDialect);
const types = new SqlDefinitionRepository(executor, postgresDialect);
const here = (work) => withRequestContext(jobContext('s1'), work);
const insert = (table, row) =>
  psql(`INSERT INTO ${table} (${Object.keys(row).map((name) => `"${name}"`).join(', ')}) VALUES (${Object.values(row).map(literal).join(', ')});`);
const amounts = () => JSON.parse(psql(`SELECT json_object_agg(id, CAST("values" AS JSONB)->'amount') FROM metaobject_entries WHERE store_id = 's1';`));

before(() => {
  if (skip) return;
  psql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`);
  const ddls = contentManifest.entities
    .filter(({ tableName }) => TABLES.includes(tableName))
    .map((entity) => buildEntityDdl(postgresDialect, entity, contentManifest.resources.find((resource) => resource.entity === entity.name)));
  psql(ddls.flatMap((ddl) => [ddl.createTable, ...ddl.indexes.map((index) => index.sql)]).map((sql) => `${sql};`).join('\n'));
  insert('metaobject_definitions', { id: 'd1', store_id: 's1', handle: 'order', type: 'order', name: 'Order', fields: JSON.stringify([field('integer')]), hidden_fields: '[]', version: 1 });
  for (let at = 0; at < 120; at += 1) {
    insert('metaobject_entries', { id: `e${at}`, store_id: 's1', definition_id: 'd1', handle: `h${at}`, values: JSON.stringify({ amount: at }), status: 'draft', display_name: `h${at}`, version: 1 });
  }
});

after(() => {
  if (!skip) psql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`);
});

test('a save beside a change of kind is never stored as the old kind', { skip }, () => here(async () => {
  const type = await types.findById('d1');
  const mine = await entries.findById('e7');
  const next = { ...type, fields: [field('decimal')], version: 2 };
  const save = { ...mine, values: { amount: 777 }, version: 2 };
  const [changed, saved] = await Promise.allSettled([
    entries.changeFieldTypes(next, 1, [{ from: 'integer', to: field('decimal') }]),
    entries.update(save, 1, type.fields),
  ]);
  assert.deepEqual(changed, { status: 'fulfilled', value: null });
  const held = amounts();
  assert.equal(held.e7, saved.status === 'fulfilled' ? '777' : '7');
  assert.ok(Object.values(held).every((value) => typeof value === 'string'));
  await assert.rejects(entries.insert({ ...mine, id: 'late', handle: 'late', values: { amount: 5 }, version: 1 }, type.fields), { status: 409 });
}));

test('one value that does not fit leaves the type and every entry alone', { skip }, () => here(async () => {
  psql(`UPDATE metaobject_entries SET "values" = '{"amount":"7.5"}' WHERE id IN ('e3', 'e4');`);
  const type = await types.findById('d1');
  const before = amounts();
  const next = { ...type, fields: [field('integer')], version: type.version + 1 };
  assert.deepEqual(await entries.changeFieldTypes(next, type.version, [{ from: 'decimal', to: field('integer') }]), { key: 'amount', count: 2 });
  assert.deepEqual(amounts(), before);
  assert.equal((await types.findById('d1')).version, type.version);
}));

test('a taken address costs the save its transaction, and the next one goes in', { skip }, () => here(async () => {
  const like = await entries.findById('e7');
  const type = await types.findById('d1');
  const row = (id, handle) => ({ ...like, id, handle, version: 1 });
  // Nothing is known to be taken, as when two people save at once.
  const save = (id, base) =>
    writeNamed({ base, taken: new Set() }, (handle) => entries.insert(row(id, handle), type.fields));
  assert.equal((await save('n1', 'おかし')).handle, 'おかし');
  assert.equal((await save('n2', 'おかし')).handle, 'おかし-2');
  assert.equal((await save('n3', 'おがし')).handle, 'おがし', 'another letter is another address here');
  const both = await Promise.all([save('n4', 'новости'), save('n5', 'новости')]);
  assert.deepEqual(both.map(({ handle }) => handle).sort(), ['новости', 'новости-2']);

  // Why the retry is around the transaction and never inside one that is open.
  const tx = await executor.begin();
  const into = (id, handle) => tx.execute(
    'INSERT INTO metaobject_entries (id, store_id, definition_id, handle, status, version) VALUES ($1, $2, $3, $4, $5, $6)',
    [id, 's1', 'd1', handle, 'draft', 1],
  );
  await assert.rejects(writeNamed({ base: 'おかし', taken: new Set() }, (handle) => into('n6', handle)), /transaction is aborted/);
  await tx.rollback();
}));

test('a rename onto a taken address ends with one new handle and one old one recorded', { skip }, () => here(async () => {
  const type = await types.findById('d1');
  const before = await entries.findById('n3');
  const recorded = () => psql("SELECT COALESCE(string_agg(was || '>' || subject_id, ','), '') FROM earlier_handles");
  assert.equal(recorded(), '');
  let tries = 0;
  const saved = await writeNamed({ base: 'новости', taken: new Set() }, (handle) => {
    tries += 1;
    return entries.update({ ...before, handle, version: before.version + 1 }, before.version, type.fields, before.handle);
  });
  assert.deepEqual([tries, saved.handle], [3, 'новости-3'], 'the first two were taken');
  assert.equal((await entries.findById('n3')).handle, 'новости-3');
  assert.equal(recorded(), `${before.handle}>n3`, 'what the refused tries recorded went with them');

  // A rename whose old handle cannot be recorded does not happen.
  psql('ALTER TABLE earlier_handles RENAME TO put_away;');
  await assert.rejects(entries.update({ ...saved, handle: 'elsewhere', version: saved.version + 1 }, saved.version, type.fields, saved.handle));
  psql('ALTER TABLE put_away RENAME TO earlier_handles;');
  assert.equal((await entries.findById('n3')).handle, 'новости-3');
}));
