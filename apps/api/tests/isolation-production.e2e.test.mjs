/**
 * apps/api · tests/isolation-production.e2e.test.mjs
 * A production API with mistakes in its queries: what is refused, what is only
 * reported, and where the operator finds it.
 *
 * The real process, with `faulty-queries.cjs` loaded first.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { inspectDeployment } from '../../../tools/platform-cli/src/deployment-doctor.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';

const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('stack', OWN_API_NEEDS));

const START = (mode) => ({
  NODE_ENV: mode, SESSION_SECRET: randomUUID() + randomUUID(), MAIL_TRANSPORT: 'disabled', SMTP_HOST: '',
  NODE_OPTIONS: `--require ${JSON.stringify(join(ROOT, 'apps/api/tests/faulty-queries.cjs'))}`,
});

for (const [mode, halfNamed] of [['production', 200], ['development', 500]]) {
  describe(`mistaken queries in ${mode}`, { skip: SKIP, concurrency: 1 }, () => {
    let api, pool, cookie;
    let output = '';
    const ask = (path, body) =>
      fetch(`${api.url}/2026-01${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { ...cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const said = () => output.split('\n').filter((line) => line.startsWith('[isolation]'));

    before(async () => {
      api = await startOwnApi('_isolation', START(mode));
      api.process.stderr.on('data', (chunk) => { output += chunk; });
      pool = await createMysqlPool(api.database);
      await pool.query("DELETE FROM platform_settings WHERE handle LIKE 'isolation.%'");
      const email = 'dev@acme.test';
      const { data } = await (await ask('/auth/login', { email })).json();
      const signedIn = await ask('/auth/login', { rid: data.rid, email, password: 'a-perfectly-fine-passphrase' });
      cookie = { cookie: /df_session=[^;]+/.exec(signedIn.headers.get('set-cookie'))[0] };
      assert.equal((await ask('/auth/switch-store', { storeId: 'seed-store-us' })).status, 200);
    });
    after(async () => {
      await pool?.end();
      await api?.stop();
    });

    test('no store at all is refused, every time, and said once', async () => {
      for (let again = 0; again < 5; again += 1) {
        assert.equal((await ask('/platform/webhook-deliveries')).status, 500);
      }
      const lines = said().filter((line) => line.includes('It was refused'));
      assert.equal(lines.length, 1, said().join('\n'));
      assert.match(lines[0], /webhooks\.controller\.js:\d+\) asks for "webhook_deliveries"/);
    });

    test(`a store for one table of two answers ${halfNamed}, and is said once`, async () => {
      for (let again = 0; again < 5; again += 1) assert.equal((await ask('/platform/webhooks')).status, halfNamed);
      const lines = said().filter((line) => line.includes('"webhook_subscriptions"'));
      assert.equal(lines.length, 1, said().join('\n'));
      assert.match(lines[0], mode === 'production' ? /It ran/ : /It was refused/);
      assert.doesNotMatch(lines[0], /nobody-may-read|SELECT/);
    });

    test(mode === 'production' ? '`platform doctor` tells the operator' : 'nothing is kept for the operator', async () => {
      const found = (await inspectDeployment(ROOT, { ...process.env, DATABASE_URL: api.database }))
        .filter(({ subject }) => subject === 'Stores kept apart')
        .map(({ level, detail }) => `${level} ${detail}`)
        .sort();
      if (mode !== 'production') return assert.match(found.join('\n'), /^ok [^\n]*$/);
      assert.equal(found.length, 2, found.join('\n'));
      assert.match(found.join('\n'), /"webhook_deliveries".*It was refused[^]*"webhook_subscriptions".*It ran/);
      return undefined;
    });
  });
}
