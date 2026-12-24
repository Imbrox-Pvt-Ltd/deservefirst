/**
 * apps/api · tests/policy-race.e2e.test.mjs
 * A policy two people write at once: one is kept, the others are told, and every
 * text that was ever saved can be put back.
 * SKIPPED unless `API_TEST_URL` and `DATABASE_URL` name a stack.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';

const { createConnection } = createRequire(import.meta.url)('mysql2/promise');
const STORE = 'seed-store-in';

test('nobody saves over a policy they have not read', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('polrace');
  t.after(() => api.stop());
  const db = await createConnection(api.database);
  t.after(() => db.end());
  await db.query('DELETE FROM policies WHERE store_id = ?', [STORE]);

  const { admin } = await merchantOf(askerOf(api), { storeId: STORE });
  const save = (version, body) => admin('PATCH', '/content/policies/refund', { version, body });
  const stored = async () => (await admin('GET', '/content/policies')).data.find(({ policyType }) => policyType === 'refund');

  let version = (await stored()).version;
  assert.equal(version, 0);
  const kept = [];
  // The first round has no row yet: there it is an insert that meets an insert.
  for (let round = 0; round < 5; round += 1) {
    const answers = await Promise.all([1, 2, 3, 4].map((who) => save(version, `<p>Round ${round}, person ${who}.</p>`)));
    assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409, 409], answers.map(({ text }) => text).join('\n'));
    assert.ok(answers.filter(({ status }) => status === 409).every(({ errors }) => errors[0].code === 'conflict'));
    const won = answers.find(({ status }) => status === 200).data;
    const now = await stored();
    assert.deepEqual([now.body, now.version], [won.body, won.version]);
    version = now.version;
    kept.unshift(won.body);
  }
  assert.equal((await admin('PATCH', '/content/policies/refund', { body: '<p>No version.</p>' })).status, 409);

  const { data: list } = await admin('GET', '/content/policies/refund/revisions');
  assert.deepEqual(list.map(({ body }) => body), kept);
  assert.ok(list.every(({ authorName }) => authorName));
  const back = await admin('POST', `/content/policies/refund/revisions/${list.at(-1).id}/restore`);
  assert.deepEqual([back.status, back.data.body, back.data.version], [200, kept.at(-1), version + 1]);
  assert.equal((await admin('POST', `/content/policies/privacy/revisions/${list[0].id}/restore`)).status, 422);
});
