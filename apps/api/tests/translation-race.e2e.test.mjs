/**
 * apps/api · tests/translation-race.e2e.test.mjs
 * Two people save a translation at the same moment: one is told, none is lost.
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
/** Few enough for the limit on one person's requests. */
const ROUNDS = 4;
const PEOPLE = 3;

test('of several saves at once on one text, exactly one is kept and the rest are told', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('trrace');
  t.after(() => api.stop());
  const { admin } = await merchantOf(askerOf(api), { storeId: STORE });
  const ok = async (...call) => {
    const answer = await admin(...call);
    assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 400)}`);
    return answer.data;
  };
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const pool = await createMysqlPool(api.database);
  t.after(() => pool.end());
  await pool.query('UPDATE stores SET locales = ? WHERE id = ?', [JSON.stringify(['en-US', 'fr-CA']), STORE]);
  for (const table of ['blog_posts', 'blogs', 'pages']) {
    await pool.query(`DELETE FROM ${table} WHERE store_id = ? AND title LIKE 'Quagga%'`, [STORE]);
  }

  const body = '<p>Words.</p>';
  const blog = await ok('POST', '/content/blogs', { title: 'Quagga', handle: 'quagga' });
  const post = await ok('POST', '/content/blog_posts', { blogId: blog.id, title: 'Quagga post', handle: 'quagga-post', body });
  const page = await ok('POST', '/content/pages', { title: 'Quagga page', handle: 'quagga-page', body });
  const policies = await ok('GET', '/content/policies');
  const { version } = policies.find(({ policyType }) => policyType === 'privacy');
  await ok('PATCH', '/content/policies/privacy', { version, title: 'Privacy policy', body });

  for (const path of [`/content/blog_posts/${post.id}`, `/content/pages/${page.id}`, '/content/policies/privacy']) {
    const at = `${path}/translations`;
    const read = async () => {
      const { entries } = await ok('GET', `${at}?locale=fr-CA`);
      const by = (key) => Object.fromEntries(entries.map((entry) => [entry.field, entry[key]]));
      return { values: by('value'), revisions: by('revision') };
    };
    const send = (values, revisions) => admin('PATCH', at, { locale: 'fr-CA', values, revisions });
    await ok('PATCH', at, { locale: 'fr-CA', values: { body: '', title: '' } });

    for (let round = 0; round < ROUNDS; round += 1) {
      const seen = await read();
      // The first round has no row to change, and every third one clears: an
      // insert, an update and a delete each meet themselves. Only accents
      // differ, which the database takes for the same words.
      const words = Array.from({ length: PEOPLE }, (_, person) => `<p>${round} ${'eéèê'[person]}t</p>`);
      const answers = await Promise.all(words.map((mine, person) =>
        send({ ...seen.values, title: `T ${round} ${person}`, body: round % 3 === 2 && person === 0 ? '' : mine }, seen.revisions)));
      const kept = answers.flatMap(({ status }, person) => (status === 200 ? [person] : []));
      const said = `${path} round ${round}: ${answers.map(({ status }) => status)}`;
      assert.equal(kept.length, 1, said);
      for (const [person, answer] of answers.entries()) {
        if (person === kept[0]) continue;
        assert.equal(answer.status, 409, said);
        assert.match(answer.text, /translation\.stale/, said);
      }
      const [winner] = kept;
      const { values } = await read();
      // Whole: the title and the body are one person's.
      assert.equal(values.title, `T ${round} ${winner}`, said);
      assert.equal(values.body, round % 3 === 2 && winner === 0 ? '' : words[winner], said);
    }

    // Two people on two different fields, each sending both, as the screen does.
    const seen = await read();
    const both = await Promise.all([
      send({ ...seen.values, title: 'Only the title' }, seen.revisions),
      send({ ...seen.values, body: '<p>Only the body</p>' }, seen.revisions),
    ]);
    assert.deepEqual(both.map(({ status }) => status), [200, 200], path);
    const { values } = await read();
    assert.deepEqual([values.title, values.body], ['Only the title', '<p>Only the body</p>'], path);
  }
});
