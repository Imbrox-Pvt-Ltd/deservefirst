/**
 * apps/api · tests/translation-conflict-kinds.e2e.test.mjs
 * Whatever is translated: the second of two people is told, and covers nothing.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const require = createRequire(import.meta.url);
const STORE = 'seed-store-in';

test('two people translate the same text: the second is refused, for every kind of content', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('trkinds');
  t.after(() => api.stop());
  const { admin } = await merchantOf(askerOf(api), { storeId: STORE });
  // One person asking this fast meets the API's own limit. Refused is not done, so it is safe to repeat.
  const patient = async (...call) => {
    let answer = await admin(...call);
    while (answer.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1100));
      answer = await admin(...call);
    }
    return answer;
  };
  const ok = async (...call) => {
    const answer = await patient(...call);
    assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 400)}`);
    return answer.data;
  };
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const pool = await createMysqlPool(api.database);
  t.after(() => pool.end());
  await pool.query('UPDATE stores SET locales = ? WHERE id = ?', [JSON.stringify(['en-US', 'fr-CA']), STORE]);

  const run = Date.now().toString(36);
  const body = '<p>Words.</p>';
  const blog = await ok('POST', '/content/blogs', { title: 'Numbat', handle: `numbat-${run}` });
  const post = await ok('POST', '/content/blog_posts', { blogId: blog.id, title: 'Numbat post', handle: `numbat-${run}`, body });
  const page = await ok('POST', '/content/pages', { title: 'Numbat page', handle: `numbat-${run}`, body });
  const menu = await ok('POST', '/content/menus', {
    title: 'Numbat menu', handle: `numbat-${run}`,
    items: [{ id: `i-${run}`, title: 'Start', target: 'home', url: '/', subjectId: null, children: [] }],
  });
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: `numbat_${run}`, name: 'Numbat', displayNameKey: 'name',
    settings: { hasPages: true, address: `numbats-${run}`, listTitle: 'All numbats', translatable: true },
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text', required: true }],
  });
  const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'One' }, status: 'draft' });
  const policies = await ok('GET', '/content/policies');
  const { version } = policies.find(({ policyType }) => policyType === 'privacy');
  await ok('PATCH', '/content/policies/privacy', { version, title: 'Privacy policy', body });

  const kinds = {
    post: `/content/blog_posts/${post.id}`,
    blog: `/content/blogs/${blog.id}`,
    page: `/content/pages/${page.id}`,
    policy: '/content/policies/privacy',
    menu: `/content/menus/${menu.id}`,
    'content type': `/content/metaobject-definitions/${type.id}`,
    entry: `/content/metaobjects/${entry.id}`,
  };
  for (const [kind, path] of Object.entries(kinds)) {
    const at = `${path}/translations`;
    const read = async () => (await ok('GET', `${at}?locale=fr-CA`)).entries;
    const all = await read();
    // An address may not hold a space, and is refused for that first.
    const fields = all.map(({ field }) => field).filter((field) => field !== 'handle');
    assert.ok(fields.length > 0, kind);
    if (kind === 'menu') assert.ok(fields.some((field) => field.startsWith('item:')), 'the labels too');
    for (const field of fields) {
      const { revision } = all.find((one) => one.field === field);
      const send = (value) => patient('PATCH', at, { locale: 'fr-CA', values: { [field]: value }, revisions: { [field]: revision } });
      const said = `${kind}, ${field}`;
      // New words each time: a policy is there once, and keeps what an earlier run left.
      const first = await send(`Ann ${run}`);
      assert.equal(first.status, 200, `${said}: ${first.text.slice(0, 300)}`);
      const second = await send(`Ben ${run}`);
      assert.equal(second.status, 409, said);
      assert.match(second.text, /translation\.stale/, said);
      assert.match((await read()).find((one) => one.field === field).value, new RegExp(`Ann ${run}`), said);
    }
  }
});
