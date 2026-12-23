/**
 * apps/api · tests/field-type-change.e2e.test.mjs
 * Another kind for a field that thousands of entries hold, over HTTP, while
 * colleagues go on saving entries of that type.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const PASSWORD = 'a-perfectly-fine-passphrase';
const MANY = 3_000;
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let pool;
let query;
let cookie;

const call = async (method, path, body) => {
  const response = await fetch(`${api.url}/2026-01${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json();
  // A seat may ask twenty times a second; the third test comes right after a busy one.
  if (response.status === 429) {
    await new Promise((done) => setTimeout(done, 1_000));
    return call(method, path, body);
  }
  cookie ??= /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0];
  return { status: response.status, data: answer.data, error: answer.errors?.[0] };
};
const ok = async (...asked) => {
  const answer = await call(...asked);
  assert.ok(answer.status < 300, `${asked[0]} ${asked[1]}: ${JSON.stringify(answer.error)}`);
  return answer.data;
};

const amount = (type) => ({ key: 'amount', name: 'Amount', type });
const NAME = { key: 'name', name: 'Name', type: 'single_line_text' };
const newType = (type) =>
  ok('POST', '/content/metaobject-definitions', { type: `k_${run}_${type}`, name: 'Order', fields: [NAME, amount(type)] });
const retype = (type, version, kind) =>
  call('PATCH', `/content/metaobject-definitions/${type.id}`, { version, fields: [NAME, amount(kind)] });
const stored = async (type) =>
  (await query.table('metaobject_entries', { scope: 'none' }).select('id', 'values', 'version', 'search_text').where('definition_id', type.id).get()).map((row) => ({
    id: row.id, version: Number(row.version), text: row.search_text,
    amount: (typeof row.values === 'string' ? JSON.parse(row.values) : row.values).amount,
  }));

/** Straight into the table: what matters here is how many there are. */
const fill = async (type, count, valueOf) => {
  const rows = Array.from({ length: count }, (_, at) => ({
    id: `${type.id.slice(0, 24)}-${String(at).padStart(6, '0')}`, store_id: HERE, definition_id: type.id, handle: `n${at}`,
    values: JSON.stringify({ name: `Order ${at}`, amount: valueOf(at) }), status: 'draft', display_name: `Order ${at}`, search_text: `Order ${at}`, version: 1,
  }));
  for (let at = 0; at < rows.length; at += 500) await query.table('metaobject_entries', { scope: 'none' }).insert(rows.slice(at, at + 500));
};

before(async () => {
  if (skip) return;
  api = await startOwnApi('_retype', {});
  await forgetContentTypes(api);
  pool = await createMysqlPool(api.database);
  query = new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
  await call('POST', '/auth/login', { email: 'dev@acme.test', password: PASSWORD });
  await ok('POST', '/auth/switch-store', { storeId: HERE });
});

after(async () => {
  await pool?.end();
  await api?.stop();
});

test('values that do not fit are counted, and nothing is changed', { skip }, async () => {
  const type = await newType('single_line_text');
  await fill(type, 260, (at) => (at % 100 === 7 ? 'about ten' : String(at)));
  const before = await stored(type);
  const refused = await retype(type, type.version, 'integer');
  assert.deepEqual([refused.status, refused.error.reason], [422, 'content.error.fieldValuesDoNotFit']);
  assert.deepEqual(refused.error.params, { field: 'Amount', count: 3 });
  assert.deepEqual(await stored(type), before);
  assert.equal((await ok('GET', `/content/metaobject-definitions/${type.id}`)).version, type.version);
});

test('thousands of values change kind together while colleagues save', { skip }, async () => {
  const type = await newType('integer');
  await fill(type, MANY, (at) => at);
  const ids = (await stored(type)).map(({ id }) => id);

  let going = true;
  const answers = new Map();
  let slowest = 0;
  const count = (status) => answers.set(status, (answers.get(status) ?? 0) + 1);
  const timed = async (...asked) => {
    const from = performance.now();
    const answer = await call(...asked);
    slowest = Math.max(slowest, performance.now() - from);
    count(answer.status);
  };
  const colleague = async (seat) => {
    for (let at = seat; going; at += 3) {
      const [first, second] = [ids[at], ids[ids.length - 1 - at]];
      await timed('PATCH', `/content/metaobjects/${first}`, { version: 1, values: { name: `By ${seat}`, amount: 1_000_000 + at } });
      await timed('POST', '/content/metaobjects', { definitionId: type.id, values: { name: `New ${seat} ${at}`, amount: at } });
      await timed('PATCH', `/content/metaobjects/${second}`, { version: 1, status: 'published' });
    }
  };
  const colleagues = [0, 1, 2].map(colleague);
  await new Promise((done) => setTimeout(done, 100));
  const from = performance.now();
  const changed = await retype(type, type.version, 'decimal');
  const took = Math.round(performance.now() - from);
  await new Promise((done) => setTimeout(done, 300));
  going = false;
  await Promise.all(colleagues);

  assert.equal(changed.status, 200, JSON.stringify(changed.error));
  const wrong = (await stored(type)).filter(({ amount: held }) => typeof held !== 'string');
  assert.deepEqual(wrong, [], 'an old value was saved under the new kind');
  assert.ok([...answers.keys()].every((status) => [200, 201, 409].includes(status)), JSON.stringify([...answers]));
  console.log(`# ${MANY} entries in ${took} ms; slowest save beside it ${Math.round(slowest)} ms; ${JSON.stringify([...answers])}`);
});

test('of two changes of one type at the same moment, one wins and the other is told', { skip }, async () => {
  const type = await newType('decimal');
  await fill(type, 200, (at) => String(at));
  const both = await Promise.all([retype(type, type.version, 'integer'), retype(type, type.version, 'single_line_text')]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);
  const kind = both[0].status === 200 ? 'number' : 'string';
  assert.ok((await stored(type)).every(({ amount: held }) => typeof held === kind));
});
