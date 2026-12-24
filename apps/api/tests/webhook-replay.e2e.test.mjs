/**
 * apps/api · tests/webhook-replay.e2e.test.mjs
 * Sending a webhook again: over HTTP for a merchant, and in each database for
 * whose delivery it is.
 *
 * The button answered 500 for everybody: the delivery was looked up without a
 * store, which the tenant guard refuses inside a request.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { buildEntityDdl } from '../dist/core/database/schema-builder.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { platformManifest } from '../dist/core/platform.manifest.js';
import { SqlWebhookDeliveryRepository } from '../dist/core/webhooks/index.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { psqlPool } from './psql-sessions.mjs';
import { skipNote } from './stack.mjs';

const OURS = 'seed-store-us';
const THEIRS = 'seed-store-in';
const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('stack', OWN_API_NEEDS));

describe('sending a webhook again', { skip: SKIP }, () => {
  let api, pool, cookie, receiver, url;
  const hits = [];

  const post = (path, body = {}) =>
    fetch(`${api.url}/2026-01${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...cookie }, body: JSON.stringify(body),
    });
  /** One that failed for good an hour ago, so no timer sends it. */
  const failed = async (store) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO webhook_subscriptions (id, store_id, handle, event_type, url, secret, status, consecutive_failures, version)
       VALUES (?,?,?,'catalog.product.published',?,?,'active',0,1)`,
      [id, store, id, url, 's'.repeat(64)],
    );
    await pool.query(
      `INSERT INTO webhook_deliveries (id, store_id, handle, subscription_id, event_id, event_type, payload, status, attempts, response_status, version)
       VALUES (?,?,?,?,?,'catalog.product.published','{"n":1}','dead',5,500,1)`,
      [id, store, id, id, id],
    );
    return id;
  };
  const deliveriesOf = async (id) =>
    (await pool.query('SELECT store_id, status, attempts FROM webhook_deliveries WHERE event_id = ? ORDER BY attempts DESC', [id]))[0];

  before(async () => {
    receiver = createServer((request, response) => {
      hits.push(request.headers['x-df-event-id'] ?? Object.values(request.headers).join(' '));
      response.end();
    });
    receiver.listen(0, '127.0.0.1');
    await once(receiver, 'listening');
    url = `http://localhost:${receiver.address().port}/in`;
    api = await startOwnApi('_replay', { DF_WEBHOOK_ALLOW_LOOPBACK: 'true', MAIL_TRANSPORT: 'memory' });
    pool = await createMysqlPool(api.database);
    const email = 'dev@acme.test';
    const { data } = await (await post('/auth/login', { email })).json();
    const signedIn = await post('/auth/login', { rid: data.rid, email, password: 'a-perfectly-fine-passphrase' });
    cookie = { cookie: /df_session=[^;]+/.exec(signedIn.headers.get('set-cookie'))[0] };
    assert.equal((await post('/auth/switch-store', { storeId: OURS })).status, 200);
  });
  after(async () => {
    receiver?.close();
    await pool?.end();
    await api?.stop();
  });

  test('a merchant’s own is sent, as a new delivery beside the old one', async () => {
    const id = await failed(OURS);
    const response = await post(`/platform/webhook-deliveries/${id}/replay`);
    assert.equal(response.status, 200, await response.clone().text());
    const { data } = await response.json();
    assert.equal(data.status, 'delivered');
    assert.notEqual(data.id, id);
    assert.equal(hits.length, 1);
    assert.deepEqual((await deliveriesOf(id)).map((row) => ({ ...row })), [
      { store_id: OURS, status: 'dead', attempts: 5 },
      { store_id: OURS, status: 'delivered', attempts: 1 },
    ]);
  });

  test('another store’s is not found, and neither is one that never was', async () => {
    const sent = hits.length;
    const theirs = await failed(THEIRS);
    for (const id of [theirs, randomUUID()]) {
      const response = await post(`/platform/webhook-deliveries/${id}/replay`);
      assert.equal(response.status, 404, await response.clone().text());
      assert.equal((await response.json()).errors[0].reason, 'webhooks.error.deliveryGone');
    }
    assert.equal(hits.length, sent, 'nothing was sent');
    assert.equal((await deliveriesOf(theirs)).length, 1, 'and nothing was written');
  });
});

const TABLE = 'webhook_deliveries';
const engines = {
  async mysql() {
    if (SKIP) return null;
    const { worktreeDatabase } = await import('./stack.mjs');
    const pool = await createMysqlPool(await worktreeDatabase('_replay'));
    return { dialect: mysqlDialect, query: async (sql, values = []) => (await pool.query(sql, [...values]))[0], close: () => pool.end() };
  },
  async postgres() {
    const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
    if (!database) return console.log(skipNote('Postgres database', 'DF_TEST_PG_DATABASE'));
    const psql = (sql) =>
      execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtAc', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    psql(`DROP TABLE IF EXISTS ${TABLE}; CREATE TABLE ${TABLE} (id VARCHAR(64) PRIMARY KEY, store_id VARCHAR(64), handle VARCHAR(64),
      subscription_id VARCHAR(64), event_id VARCHAR(64), event_type VARCHAR(100), payload TEXT, status VARCHAR(20), attempts INT,
      response_status INT, error TEXT, next_attempt_at TIMESTAMP(3), delivered_at TIMESTAMP(3), created_at TIMESTAMP(3), version INT)`);
    const bound = (sql, values) => sql.replace(/\?|\$(\d+)/g, (_, n) => `'${values[n ? n - 1 : bound.at++]}'`);
    return {
      dialect: postgresDialect,
      query: async (sql, values = []) => {
        bound.at = 0;
        const said = bound(sql, values);
        return /^\s*select/i.test(sql) ? JSON.parse(psql(`SELECT COALESCE(json_agg(q), '[]') FROM (${said}) q`)) : psql(said);
      },
      close: async () => void psql(`DROP TABLE ${TABLE}`),
    };
  },
};

const claimed = {
  async mysql() {
    if (SKIP) return null;
    const { worktreeDatabase } = await import('./stack.mjs');
    const pool = await createMysqlPool(await worktreeDatabase('_replay'));
    return { dialect: mysqlDialect, executor: new MysqlExecutor({ pool }), end: () => pool.end() };
  },
  async postgres() {
    const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
    if (!database) return console.log(skipNote('Postgres database', 'DF_TEST_PG_DATABASE'));
    const schema = 'webhook_claims';
    const pool = psqlPool(database, schema);
    const entity = platformManifest.entities.find(({ tableName }) => tableName === TABLE);
    await pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema};`);
    await pool.raw(`${buildEntityDdl(postgresDialect, entity, { fields: [] }).createTable};`);
    return {
      dialect: postgresDialect, executor: pool,
      end: async () => {
        await pool.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`);
        pool.end();
      },
    };
  },
};

for (const [name, open] of Object.entries(claimed)) {
  test(`${name}: of several who want to send a delivery, one gets it`, async (t) => {
    const db = await open();
    if (!db) return t.skip();
    try {
      const deliveries = new SqlWebhookDeliveryRepository(db.executor, db.dialect);
      const at = new Date('2026-01-01T00:00:00Z');
      const later = (seconds) => new Date(at.getTime() + seconds * 1000);
      const row = (status) => ({
        id: randomUUID(), subscriptionId: 's', eventId: 'e', eventType: 't', payload: '{}', status, attempts: 0,
        responseStatus: null, error: null, nextAttemptAt: at, deliveredAt: null,
      });
      const [one, done] = [row('pending'), row('delivered')];
      for (const delivery of [one, done]) await deliveries.create(OURS, delivery);
      const takers = await Promise.all(Array.from({ length: 6 }, () => deliveries.claim(one.id, at, later(60))));
      assert.deepEqual(takers.filter(Boolean), [true]);
      assert.equal(await deliveries.claim(one.id, later(59), later(119)), false, 'while it is being sent');
      assert.equal(await deliveries.claim(one.id, later(60), later(120)), true, 'when nobody finished it');
      assert.equal(await deliveries.claim(done.id, later(60), later(120)), false, 'one that is finished');
    } finally {
      await db.end();
    }
  });
}

for (const [name, open] of Object.entries(engines)) {
  test(`${name}: a delivery is found in its own store and nowhere else`, async (t) => {
    const db = await open();
    if (!db) return t.skip();
    try {
      const id = randomUUID();
      await db.query(
        `INSERT INTO ${TABLE} (id, store_id, handle, subscription_id, event_id, event_type, payload, status, attempts, version) VALUES (?,?,?,'s','e','t','{}','dead',5,1)`,
        [id, OURS, id],
      );
      const deliveries = new SqlWebhookDeliveryRepository({ query: db.query }, db.dialect);
      assert.equal((await deliveries.findInStore(OURS, id)).id, id);
      assert.equal(await deliveries.findInStore(THEIRS, id), null);
    } finally {
      await db.close();
    }
  });
}
